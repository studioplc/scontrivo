import "server-only";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import type { StorageDriver } from "./index";

/** S3-compatible driver (OVHcloud Object Storage, MinIO, AWS…). Objects are private; never served by public URL. */
export class S3Driver implements StorageDriver {
  private c: S3Client;
  constructor(private bucket: string) {
    this.c = new S3Client({
      region: process.env.S3_REGION ?? "gra",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
    });
  }
  async put(key: string, data: Buffer, contentType: string) {
    // IfNoneMatch makes the write conditional: an existing original is never overwritten.
    try {
      await this.c.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType, IfNoneMatch: "*" }));
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 412) throw new Error("Refusing to overwrite an existing object");
      throw e;
    }
  }
  async get(key: string) {
    const r = await this.c.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  async delete(key: string) {
    await this.c.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async exists(key: string) {
    return this.c.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key })).then(() => true, () => false);
  }
  async usage(prefix: string) {
    let bytes = 0, files = 0, token: string | undefined;
    do {
      const r = await this.c.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix.endsWith("/") ? prefix : prefix + "/", ContinuationToken: token }));
      for (const o of r.Contents ?? []) { files++; bytes += o.Size ?? 0; }
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return { bytes, files };
  }
}
