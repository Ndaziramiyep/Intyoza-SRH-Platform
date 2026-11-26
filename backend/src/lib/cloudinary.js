import { v2 as cloudinary } from 'cloudinary';
import { logger } from './logger.js';

// The SDK reads CLOUDINARY_URL (cloudinary://API_KEY:API_SECRET@CLOUD_NAME) by itself.
// CLOUD_NAME / API_KEY / API_SECRET are used when CLOUDINARY_URL is not set.
if (!process.env.CLOUDINARY_URL && process.env.CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUD_NAME,
    api_key: process.env.API_KEY,
    api_secret: process.env.API_SECRET,
  });
}
cloudinary.config({ secure: true });

const FOLDER = 'intyoza/articles';
// Videos above this size are sent in chunks.
const CHUNK_SIZE = 20 * 1024 * 1024;

export function isCloudinaryConfigured() {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  return Boolean(cloud_name && api_key && api_secret);
}

function uploadError(cause) {
  const err = new Error('Could not upload the file to Cloudinary');
  err.status = 502;
  err.code = 'UPLOAD_FAILED';
  err.cause = cause;
  return err;
}

/**
 * Uploads a file from disk. `kind` is 'image' or 'video'.
 * Returns the https link to save in the database and the id needed to delete it later.
 */
export async function uploadMedia(filePath, kind, { folder = FOLDER } = {}) {
  if (!isCloudinaryConfigured()) {
    const err = new Error('File uploads are not configured on the server');
    err.status = 503;
    err.code = 'UPLOADS_UNAVAILABLE';
    throw err;
  }
  try {
    const options = { resource_type: kind, folder };
    const result =
      kind === 'video'
        ? await new Promise((resolve, reject) =>
            cloudinary.uploader.upload_large(filePath, { ...options, chunk_size: CHUNK_SIZE }, (error, res) =>
              error ? reject(error) : resolve(res),
            ),
          )
        : await cloudinary.uploader.upload(filePath, options);
    return { url: result.secure_url, publicId: result.public_id, bytes: result.bytes };
  } catch (cause) {
    logger.error({ err: cause, kind }, 'Cloudinary upload failed');
    throw uploadError(cause);
  }
}

/** Removes a file from Cloudinary. Never throws: a leftover file must not break the request. */
export async function deleteMedia(publicId, kind) {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: kind, invalidate: true });
  } catch (err) {
    logger.warn({ err, publicId, kind }, 'Could not delete Cloudinary file');
  }
}
