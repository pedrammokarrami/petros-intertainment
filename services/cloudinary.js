const cloudinary = require('cloudinary').v2;
const fs = require('fs');
const path = require('path');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const FOLDER_MAP = {
  movie: 'petros/movies',
  music: 'petros/music',
  podcast: 'petros/podcasts',
  series: 'petros/series',
};

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.webm', '.avi', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.ogg', '.flac', '.aac']);

function detectResourceType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'raw';
  return 'raw';
}

async function uploadFile(filePath, type) {
  console.log(`📤 آپلود فایل به Cloudinary: ${type}`);

  const folder = FOLDER_MAP[type] || 'petros/general';
  const resourceType = detectResourceType(filePath);

  const uploadOptions = {
    folder,
    resource_type: resourceType,
  };

  if (resourceType === 'video') {
    uploadOptions.eager = [{ width: 300, height: 180, crop: 'fill', format: 'jpg' }];
    uploadOptions.eager_async = false;
  }

  const result = await cloudinary.uploader.upload(filePath, uploadOptions);

  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  let thumbnailUrl = '';
  if (resourceType === 'video') {
    thumbnailUrl = cloudinary.url(result.public_id, { resource_type: 'video', format: 'jpg', width: 300, height: 180, crop: 'fill' });
  }

  return {
    url: result.secure_url,
    public_id: result.public_id,
    duration: Math.round(result.duration || 0),
    format: result.format,
    size: result.bytes,
    thumbnail_url: thumbnailUrl,
  };
}

async function uploadImage(filePath, type, folderSuffix) {
  console.log(`📤 آپلود تصویر به Cloudinary`);

  const folder = `${FOLDER_MAP[type] || 'petros/general'}/${folderSuffix || 'thumbnails'}`;

  const result = await cloudinary.uploader.upload(filePath, {
    folder,
    resource_type: 'image',
  });

  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  return {
    url: result.secure_url,
    public_id: result.public_id,
    format: result.format,
    size: result.bytes,
  };
}

async function deleteFile(public_id) {
  console.log(`🗑️ حذف فایل از Cloudinary: ${public_id}`);
  try {
    return await cloudinary.uploader.destroy(public_id, { resource_type: 'video' });
  } catch {
    try {
      return await cloudinary.uploader.destroy(public_id, { resource_type: 'raw' });
    } catch {
      return await cloudinary.uploader.destroy(public_id, { resource_type: 'image' });
    }
  }
}

function generateThumbnail(public_id) {
  return cloudinary.url(public_id, { format: 'jpg', width: 300, height: 180, crop: 'fill' });
}

module.exports = { uploadFile, uploadImage, deleteFile, generateThumbnail };
