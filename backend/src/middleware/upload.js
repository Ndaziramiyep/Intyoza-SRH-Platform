import multer from 'multer';
import os from 'node:os';
import fs from 'node:fs/promises';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB (Cloudinary free plan limit per video)

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

/** 'image', 'video', or null for anything else. */
export const mediaKind = (mimetype) => (IMAGE_TYPES.includes(mimetype) ? 'image' : VIDEO_TYPES.includes(mimetype) ? 'video' : null);

function fileError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.code = status === 413 ? 'FILE_TOO_LARGE' : 'INVALID_FILE';
  return err;
}

// Files go to a temp folder (not memory) so large videos don't use up the server's RAM.
const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!mediaKind(file.mimetype)) {
      return cb(fileError(400, `media must be an image (${IMAGE_TYPES.join(', ')}) or a video (${VIDEO_TYPES.join(', ')})`));
    }
    cb(null, true);
  },
}).single('media');

async function removeTempFile(req) {
  if (req.file?.path) await fs.unlink(req.file.path).catch(() => undefined);
}

/**
 * Accepts one optional "media" file (an image or a video) sent as multipart/form-data.
 * JSON requests pass straight through. The file ends up on req.file, with req.file.kind = 'image' | 'video'.
 */
export function articleMedia(req, res, next) {
  upload(req, res, async (err) => {
    if (err) {
      await removeTempFile(req);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') return next(fileError(413, `File is too large (max ${MAX_VIDEO_BYTES / 1024 / 1024} MB)`));
        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
          return next(fileError(400, 'Send one file, in the "media" field'));
        }
        return next(fileError(400, err.message));
      }
      return next(err);
    }

    if (req.file) {
      req.file.kind = mediaKind(req.file.mimetype);
      if (req.file.kind === 'image' && req.file.size > MAX_IMAGE_BYTES) {
        await removeTempFile(req);
        return next(fileError(413, `Image is too large (max ${MAX_IMAGE_BYTES / 1024 / 1024} MB)`));
      }
    }

    // Always clean up the temp file once the response is done.
    res.on('finish', () => void removeTempFile(req));
    res.on('close', () => void removeTempFile(req));
    next();
  });
}

/**
 * One file in the multipart field `field`. `types` maps each accepted MIME type to a kind
 * (e.g. 'application/pdf' → 'document'); `maxBytes` gives the size limit of each kind.
 * The file ends up on req.file with req.file.kind. A file is required.
 */
export function singleFile({ field = 'file', types, maxBytes }) {
  const largest = Math.max(...Object.values(maxBytes));
  const mb = (bytes) => Math.round(bytes / 1024 / 1024);
  const handler = multer({
    dest: os.tmpdir(),
    limits: { fileSize: largest, files: 1 },
    fileFilter: (req, file, cb) => {
      if (!types[file.mimetype]) return cb(fileError(400, `${field} must be one of: ${Object.keys(types).join(', ')}`));
      cb(null, true);
    },
  }).single(field);

  return (req, res, next) => {
    handler(req, res, async (err) => {
      if (err) {
        await removeTempFile(req);
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') return next(fileError(413, `File is too large (max ${mb(largest)} MB)`));
          return next(fileError(400, `Send one file, in the "${field}" field`));
        }
        return next(err);
      }
      if (!req.file) return next(fileError(400, `Send a file in the "${field}" field (multipart/form-data)`));
      req.file.kind = types[req.file.mimetype];
      if (req.file.size > maxBytes[req.file.kind]) {
        await removeTempFile(req);
        return next(fileError(413, `This ${req.file.kind} is too large (max ${mb(maxBytes[req.file.kind])} MB)`));
      }
      res.on('finish', () => void removeTempFile(req));
      res.on('close', () => void removeTempFile(req));
      next();
    });
  };
}
