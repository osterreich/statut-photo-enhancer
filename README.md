# Statut Photo Enhancer

Next.js application for enhancing JPEG, PNG and WebP photos. Originals and results stay in a private Amazon S3 bucket. OpenAI Responses API edits photos in the background, and Sharp creates watermarked previews.

## Local development

1. Copy `.env.example` to `.env.local` and set the S3 bucket, region, DynamoDB table name, and OpenAI settings.
2. Make sure the AWS SDK can resolve credentials locally through the AWS CLI profile, IAM Identity Center, or environment variables.
3. Start the app:

```bash
npm run dev
```

Open http://localhost:3000.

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
successful callback. Linked jobs and their daily usage follow the account
across devices. Jobs retain their existing expiration dates.

## DynamoDB jobs table

Jobs and photos are stored in a single-table DynamoDB design. Job records use
`PK=JOB#{jobId}, SK=JOB`; photo records use the same partition key and
`SK=PHOTO#{photoId}`. The app calculates progress from the photo records.
The table definition is in
`infrastructure/dynamodb-jobs-table.yaml`.

The `OwnerIndex` GSI uses `GSI1PK` and `GSI1SK` to list jobs for an account or
guest session. The app stores two records per claimed session in the same
table so that it can look up the claim and list an account's claimed sessions.

Set `DYNAMODB_TABLE_NAME` to the deployed table name. `DYNAMODB_REGION` is
optional and falls back to `S3_REGION`.

The app runtime role needs `dynamodb:PutItem`, `dynamodb:GetItem`,
`dynamodb:Query`, `dynamodb:UpdateItem`, `dynamodb:DeleteItem`, and
`dynamodb:ConditionCheckItem` on the table. `dynamodb:Query` also covers
the `OwnerIndex` index.

For anonymous users, jobs are associated with a hashed session identifier.
The raw session identifier is stored only in an `HttpOnly` cookie named
`photo_session`; it is never sent to the client application or stored in
DynamoDB.

## Orders and Stripe Checkout

Orders use the existing DynamoDB table and do not require a new index:
`PK=JOB#{jobId}, SK=ORDER`. Each job has at most one order. The order stores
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

For Amplify, add the variables from `.env.example` in the app environment settings. `amplify.yml` writes these values to `.env.production` before the Next.js build so they are available to the server runtime. The 10 MB upload size limit, allowed image types, and S3 upload prefix are defined in `lib/upload-constants.ts`. The region variable is named `S3_REGION` because Amplify reserves the `AWS_` prefix. Do not add long-lived AWS access keys to Amplify environment variables; attach an IAM SSR Compute role instead.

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
