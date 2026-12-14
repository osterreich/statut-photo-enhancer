import { GetCommand, paginateQuery, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";

import { getDynamoDbDocumentClient } from "@/lib/dynamodb-client";
import { getDynamoDbConfig } from "@/lib/dynamodb-config";

export function guestSessionKey(sessionId: string) {
  return { PK: `SESSION#${sessionId}`, SK: "ACCOUNT" };
}

export function accountLinksKey(userId: string) {
  return { PK: `ACCOUNT#${userId}`, SK: "LINKS" };
}

export async function claimGuestSession(sessionId: string, userId: string) {
  const { tableName } = getDynamoDbConfig();
  await getDynamoDbDocumentClient().send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: tableName,
            Item: { ...guestSessionKey(sessionId), userId },
            ConditionExpression: "attribute_not_exists(PK) OR userId = :userId",
            ExpressionAttributeValues: { ":userId": userId },
          },
        },
        {
          Put: {
            TableName: tableName,
            Item: { PK: `ACCOUNT#${userId}`, SK: sessionId },
          },
        },
        {
          Update: {
            TableName: tableName,
            Key: accountLinksKey(userId),
            UpdateExpression: "ADD revision :one",
            ExpressionAttributeValues: { ":one": 1 },
          },
        },
      ],
    }),
  );
}

export async function getGuestSessionAccount(sessionId: string): Promise<string | undefined> {
  const { Item } = await getDynamoDbDocumentClient().send(
    new GetCommand({
      TableName: getDynamoDbConfig().tableName,
      Key: guestSessionKey(sessionId),
      ConsistentRead: true,
    }),
  );
  return Item?.userId;
}

export async function listClaimedGuestSessions(userId: string): Promise<string[]> {
  const pages = paginateQuery(
    { client: getDynamoDbDocumentClient() },
    {
      TableName: getDynamoDbConfig().tableName,
      KeyConditionExpression: "PK = :accountKey",
      ExpressionAttributeValues: { ":accountKey": `ACCOUNT#${userId}` },
      ConsistentRead: true,
    },
  );

  const sessionIds: string[] = [];
  for await (const { Items = [] } of pages) {
    sessionIds.push(...Items.filter(({ SK }) => SK !== "LINKS").map(({ SK }) => SK as string));
  }
  return sessionIds;
}
