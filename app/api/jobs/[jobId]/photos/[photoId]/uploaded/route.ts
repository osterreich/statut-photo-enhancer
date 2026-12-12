import { getJobForOwner, markPhotoDraft } from "@/lib/job-repository";
import { PHOTO_STATUSES } from "@/lib/job-types";
import { confirmS3Upload } from "@/lib/s3-storage-service";
import { getRequestIdentity } from "@/lib/session";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ jobId: string; photoId: string }> },
) {
  const { jobId, photoId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);
  const photo = result?.photos.find((item) => item.photoId === photoId);

  if (!photo) {
    return Response.json({ message: "Photo not found" }, { status: 404 });
  }

  if (photo.status === PHOTO_STATUSES.PENDING_UPLOAD) {
    await confirmS3Upload(photo.originalKey);
    await markPhotoDraft(jobId, photoId);
  }

  return new Response(null, { status: 204 });
}
