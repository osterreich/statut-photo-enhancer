# Statut Photo Enhancer

Next.js application for enhancing JPEG, PNG and WebP photos. Originals and results stay in a private Amazon S3 bucket. OpenAI Responses API edits photos in the background, and Sharp creates watermarked previews.

## Local development

1. Use Node.js 22. Copy `.env.example` to `.env.local` and set the S3, Aurora DSQL and OpenAI settings.
2. Make sure the AWS SDK can resolve credentials locally through the AWS CLI profile, IAM Identity Center, or environment variables.
3. Start the app:

```bash
npm run dev
```

Open http://localhost:3000.

## Source layout

```text
src/
  app/                      Next.js pages, root layout, favicon, and API routes
  client/
    components/             React components and their CSS module
    globals.css             Global styles imported by the root layout
    services/               Browser API calls and downloads
    helpers/               Gallery logic and demo data
    types/                 Browser-side types
  server/
    pages/                  Server rendering and data loading for UI routes
    controllers/            HTTP handlers for auth, jobs, and webhooks
    services/               Photo processing, storage, payments, and sessions
    repositories/           Database queries for jobs, orders, and guest sessions
    db/                     Drizzle client and schema
    config/                 Server settings and feature flags
    helpers/                Server-side utilities
  shared/
    constants/              Upload limits and job, photo, and order statuses
    types/                 Domain types
```

`src/app/` contains the files Next.js uses to register routes and metadata.
Each `page.tsx` exports its server page from `src/server/pages/`. Server pages
load data and render the UI from `src/client/components/`. Each `route.ts`
exports the HTTP methods from its controller. Browser requests live
in `src/client/services/`, and reusable server operations live in
`src/server/services/`. The `@/` import alias points to `src/`. Static assets,
migration files, and maintenance scripts live in `public/`, `migrations/`, and
`scripts/` at the project root.

## Application flow

`POST /api/jobs` issues short-lived presigned S3 upload policies. The browser
uploads directly to S3 and confirms each upload with Next.js, which marks
the photo as `draft`. **Upload and enhance** starts processing automatically
once every upload is confirmed.

Processing submits one background OpenAI request per photo with
`OPENAI_IMAGE_EDIT_PROMPT` and any additional instructions from the form.
Configure a project webhook at `https://YOUR_DOMAIN/api/webhooks/openai`, subscribe
to `response.completed`, and set the signing secret as `OPENAI_WEBHOOK_SECRET`.
Subscribe to `response.failed` and `response.incomplete` to log those outcomes.
For a completed edit, the route verifies the signature, retrieves the result,
and stores a quality-90 JPEG and watermarked preview in S3 before returning `204`.
`IMAGE_EDIT_MAX_EDGE` accepts a maximum longer edge in pixels (default `1600`), fixed dimensions such as `1600x1200`, or `auto` to let OpenAI choose.

The upload form also has a “Remove construction debris” option. When selected,
the server appends `OPENAI_CONSTRUCTION_DEBRIS_PROMPT` to the existing prompt.

When a job is completed, the gallery shows the cost of the selected photos.
The first order includes one free photo per account or guest session. A free
photo used in a guest session counts toward the account when the session is
linked at sign-in. For a paid order, confirming the selection opens a
Stripe-hosted Checkout Session.

The Stripe webhook endpoint is `POST /api/webhooks/stripe`. Configure it to
listen for `checkout.session.completed`,
`checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`, and `checkout.session.expired`.
Only a verified webhook changes an order to `paid`.

Stripe Checkout accepts promotion codes. Create a 100% off coupon and a
promotion code in Stripe Dashboard to allow a free test purchase through the
normal payment flow.

## Test downloads

Downloads always require a paid Stripe order. For development or staging, use a
100% off promotion code in Stripe Test Mode through the normal Checkout flow.
The download endpoint checks job access and returns short-lived signed S3 URLs.

## Google sign-in

1. Enable managed login on a Cognito User Pool and give it a domain.
2. Create a Google OAuth **Web application** client. Set the Cognito domain
   as the authorized origin and `https://<cognito-domain>/oauth2/idpresponse`
   as the redirect URI. Add its client ID and secret to the pool's Google
   identity provider. Use the `openid email profile` Google scopes and map
   `email` and `email_verified`.
3. Add a public Cognito app client with Google as its provider, the
   authorization code grant and the `openid` scope. For each environment,
   add `<APP_URL>/api/auth/callback` as a callback URL and `<APP_URL>/` as a
   sign-out URL, using the exact app origin.
4. Set `COGNITO_DOMAIN` (the full HTTPS origin), `COGNITO_USER_POOL_ID`,
   `COGNITO_APP_CLIENT_ID` and `APP_URL` in the app environment. Keep the
   Google secret in Cognito. With all three Cognito settings present, the
   upload page shows **Continue with Google**.

The app session lasts until the Cognito ID token expires. A guest session
that is present when sign-in starts is linked to the account after a
successful callback. Linked jobs follow the account across devices and retain
their existing expiration dates.

## Aurora DSQL and Drizzle

`src/server/db/schema.ts` defines the five tables. Start with an empty Aurora DSQL cluster and set `DSQL_HOST` to its endpoint hostname. The tables store the guest session hash. The raw session ID stays in the `HttpOnly` cookie `photo_session`.

- Set `DSQL_USER` to the application's database login, such as `photo_enhancer_app`. Map the Amplify SSR Compute IAM role and the local application IAM identity to that login and grant them `dsql:DbConnect` on the cluster. Grant the database login `USAGE` on `public` and `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on the app tables. Set the same default table privileges for objects that `admin` creates in `public`. [Aurora DSQL database roles and IAM authentication](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/using-database-and-iam-roles.html)
- The migration script uses Aurora DSQL's built-in `admin` role to create the `drizzle` schema and manage objects in `public`. Grant `dsql:DbConnectAdmin` on the target cluster to the IAM identities that run migrations in Amplify builds and local deploys. Use separate endpoints for environments that deploy independently. [Aurora DSQL schema permissions](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/considerations.html)

Change `src/server/db/schema.ts`, run `npm run db:generate`, then review and commit the new SQL and metadata in `migrations/`. If the generator adds a foreign key with `NOT VALID`, include a separate `ALTER TABLE ASYNC ... VALIDATE CONSTRAINT` statement. The AWS adapter executes each statement separately, records progress, and waits for asynchronous DDL. Keep applied files intact. [Drizzle migration behavior for Aurora DSQL](https://github.com/awslabs/aurora-dsql-orms/blob/main/node/drizzle/README.md#migrations)

`npm run deploy:local` builds the app, applies pending migrations to the configured DSQL cluster, and starts the app. Amplify builds first and runs `npm run db:migrate` before publishing. A migration failure fails the deployment. `npm run dev` uses a prepared database. You can apply pending migrations separately with `npm run db:migrate`.

Schedule `npm run db:cleanup` in your maintenance runner with application-level DSQL access. It removes expired jobs and their photo rows after three days and expired orders after 30 days. The application filters expired records even between cleanup runs. S3 objects keep their existing lifecycle.

## Orders and Stripe Checkout

Each job has at most one order, keyed by its job ID. The order stores
the Stripe Checkout Session ID, amount, currency, number of paid photos, and payment status.
Confirming a selection makes it final. The order and discarded-photo statuses are
saved together, and discarded S3 objects are removed after the response. A failed
cleanup leaves the discarded records available to job deletion. Returning from
Stripe or retrying after expiration uses the same selection and amount.

Set `STRIPE_PRICE_ID` to an active, one-time PLN Price for the photo product.
The app displays its amount and charges it for each paid photo in new orders.
For local webhook testing, use the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the printed `whsec_...` value to `STRIPE_WEBHOOK_SECRET`. In production,
create a Dashboard webhook endpoint at
`https://YOUR_DOMAIN/api/webhooks/stripe` and use its endpoint secret.

## AWS setup

The S3 bucket should remain private. Give the local AWS identity and the Amplify SSR Compute role only the permissions needed for the upload prefix:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::YOUR_BUCKET_NAME/uploads/*",
        "arn:aws:s3:::YOUR_BUCKET_NAME/processed/*"
      ]
    }
  ]
}
```

For Amplify, add the variables from `.env.example` in the app environment settings. `amplify.yml` writes these values to `.env.production` before the Next.js build so they are available to the server runtime. The 10 MB upload size limit and allowed image types are defined in `src/shared/constants/upload.ts`. The S3 upload prefix is defined in `src/server/config/upload.ts`. The region variable is named `S3_REGION` because Amplify reserves the `AWS_` prefix. Do not add long-lived AWS access keys to Amplify environment variables; attach an IAM SSR Compute role instead.

Configure bucket CORS so the browser can submit presigned uploads and read the finished photos to build the ZIP:

```bash
aws s3api put-bucket-cors \
  --bucket statut-photo-enhancer-prod \
  --cors-configuration file://s3-cors.json \
  --profile default
```

If the site uses a custom domain, add its exact `https://...` origin to `s3-cors.json` and apply the command again. S3 accepts a single `*` wildcard in an allowed origin, which is used here for Amplify preview and production subdomains.

## Build status

The UI displays the package version, environment, branch, and short commit SHA
in the footer. Amplify provides the commit and branch through `AWS_COMMIT_ID`
and `AWS_BRANCH`. The `production` branch is labeled `production`; all other Amplify
branches are labeled `development`. Set `AMPLIFY_PRODUCTION_BRANCH` if the
production branch has another name. Local development is labeled `local`.

## Scripts

```bash
npm run dev
npm run lint
npm run build
```
