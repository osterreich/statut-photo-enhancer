import { GetCommand, paginateQuery, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";

import { getDynamoDbDocumentClient } from "@/lib/dynamodb-client";
import { getDynamoDbConfig } from "@/lib/dynamodb-config";

function guestSessionKey(sessionId: string) {
  return { PK: `SESSION#${sessionId}`, SK: "ACCOUNT" };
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
    sessionIds.push(...Items.map((item) => item.SK as string));
  }
  return sessionIds;
}
