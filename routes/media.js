const express = require('express');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { analyzeWithAI } = require('../services/openrouter');
const { uploadFile, uploadImage, deleteFile } = require('../services/cloudinary');

const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2) + path.extname(file.originalname)),
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
});

const router = express.Router();
const mediaMap = new Map();

function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts = [];
  if (h > 0) parts.push(h + 'h');
  if (m > 0) parts.push(m + 'm');
  if (s > 0 || parts.length === 0) parts.push(s + 's');
  return parts.join(' ');
}

router.post('/add', async (req, res) => {
  console.log('📥 دریافت درخواست افزودن رسانه');

  const { type, title, title_fa, year, genre, file_url, thumbnail_url, duration, quality, subtitles, metadata } = req.body;

  if (!type || !title) {
    return res.status(400).json({
      error: '❌ عنوان و نوع محتوا الزامی هستند.',
      fa: 'لطفاً عنوان (title) و نوع محتوا (type) را وارد کنید.',
    });
  }

  const validTypes = ['movie', 'music', 'podcast', 'series'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({
      error: `❌ نوع "${type}" معتبر نیست.`,
      fa: `نوع "${type}" پشتیبانی نمی‌شود. گزینه‌ها: ${validTypes.join(', ')}`,
    });
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  const mediaEntry = {
    id,
    type,
    title,
    title_fa: title_fa || '',
    year: year || null,
    genre: genre || [],
    file_url: file_url || '',
    thumbnail_url: thumbnail_url || '',
    duration: duration || 0,
    quality: quality || '720p',
    subtitles: subtitles || [],
    metadata: metadata || {},
    views: 0,
    created_at: now,
    updated_at: now,
    enriched: null,
  };

  try {
    const aiInput = { title, title_fa, year, genre, type, ...metadata };
    const enriched = await analyzeWithAI(type, aiInput);
    mediaEntry.enriched = enriched;
    console.log(`✅ رسانه با موفقیت تحلیل شد: ${title} (${id})`);
  } catch (error) {
    console.error(`⚠️ خطا در تحلیل AI (رسانه ذخیره شد): ${error.message}`);
    mediaEntry.enriched = {
      description_fa: 'توضیحی ثبت نشده است.',
      tags: [],
      mood: '',
      genre: genre.length > 0 ? genre[0] : '',
      recommended_for: '',
      quality_score: null,
      similar_titles: [],
    };
  }

  mediaMap.set(id, mediaEntry);
  res.status(201).json(mediaEntry);
});

router.post('/upload', upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 },
]), async (req, res) => {
  console.log('📥 دریافت درخواست آپلود فایل');

  const { type, title, title_fa } = req.body;
  const file = req.files?.file?.[0];
  const thumbFile = req.files?.thumbnail?.[0];

  if (!file) {
    return res.status(400).json({ error: '❌ فایل الزامی است.', fa: 'لطفاً یک فایل انتخاب کنید.' });
  }
  if (!type || !title) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    if (thumbFile && fs.existsSync(thumbFile.path)) fs.unlinkSync(thumbFile.path);
    return res.status(400).json({ error: '❌ عنوان و نوع محتوا الزامی هستند.', fa: 'لطفاً عنوان و نوع را وارد کنید.' });
  }

  const validTypes = ['movie', 'music', 'podcast', 'series'];
  if (!validTypes.includes(type)) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    if (thumbFile && fs.existsSync(thumbFile.path)) fs.unlinkSync(thumbFile.path);
    return res.status(400).json({ error: `❌ نوع "${type}" معتبر نیست.`, fa: `نوع "${type}" پشتیبانی نمی‌شود.` });
  }

  try {
    console.log('☁️ آپلود فایل اصلی به Cloudinary...');
    const fileResult = await uploadFile(file.path, type);

    let thumbUrl = fileResult.thumbnail_url || '';
    if (thumbFile) {
      console.log('☁️ آپلود تصویر بند‌انگشتی به Cloudinary...');
      const imgResult = await uploadImage(thumbFile.path, type);
      thumbUrl = imgResult.url;
    }

    const addPayload = {
      type,
      title,
      title_fa: title_fa || '',
      file_url: fileResult.url,
      thumbnail_url: thumbUrl,
      duration: fileResult.duration,
      quality: type === 'music' || type === 'podcast' ? 'audio' : '1080p',
      genre: [],
      subtitles: [],
      metadata: { cloudinary_public_id: fileResult.public_id, format: fileResult.format, size: fileResult.size },
    };

    const id = uuidv4();
    const now = new Date().toISOString();
    const mediaEntry = {
      id,
      ...addPayload,
      views: 0,
      created_at: now,
      updated_at: now,
      enriched: null,
    };

    try {
      const aiInput = { title, title_fa: title_fa || '', genre: [], type, ...addPayload.metadata };
      const enriched = await analyzeWithAI(type, aiInput);
      mediaEntry.enriched = enriched;
      console.log(`✅ رساله آپلودی تحلیل شد: ${title} (${id})`);
    } catch (aiError) {
      console.error(`⚠️ خطا در تحلیل AI: ${aiError.message}`);
      mediaEntry.enriched = {
        description_fa: 'توضیحی ثبت نشده است.',
        tags: [],
        mood: '',
        genre: '',
        recommended_for: '',
        quality_score: null,
        similar_titles: [],
      };
    }

    mediaMap.set(id, mediaEntry);
    res.status(201).json(mediaEntry);
  } catch (error) {
    if (file && fs.existsSync(file.path)) fs.unlinkSync(file.path);
    if (thumbFile && fs.existsSync(thumbFile.path)) fs.unlinkSync(thumbFile.path);
    console.error(`❌ خطا در آپلود: ${error.message}`);
    res.status(500).json({
      error: '❌ خطا در آپلود فایل',
      fa: 'متأسفانه در آپلود فایل مشکلی پیش آمد.',
      details: error.message,
    });
  }
});

router.get('/search', (req, res) => {
  const { q, type, genre: genreFilter, year: yearFilter } = req.query;
  console.log(`🔍 جستجو: "${q || ''}" نوع=${type || 'همه'}`);

  let results = Array.from(mediaMap.values());

  if (q) {
    const query = q.toLowerCase();
    results = results.map(item => {
      let score = 0;
      const titleMatch = item.title?.toLowerCase().includes(query);
      const titleFaMatch = item.title_fa?.includes(query);
      const tagMatch = item.enriched?.tags?.some(t => t.toLowerCase().includes(query));

      if (titleMatch) score += 10;
      if (titleFaMatch) score += 8;
      if (tagMatch) score += 5;
      if (item.genre?.some(g => g.toLowerCase().includes(query))) score += 3;

      return { ...item, _score: score };
    }).filter(item => item._score > 0)
      .sort((a, b) => b._score - a._score);
  }

  if (type) {
    results = results.filter(item => item.type === type);
  }

  if (genreFilter) {
    const gf = genreFilter.toLowerCase();
    results = results.filter(item =>
      item.genre?.some(g => g.toLowerCase() === gf) ||
      item.enriched?.tags?.some(t => t.toLowerCase() === gf)
    );
  }

  if (yearFilter) {
    results = results.filter(item => String(item.year) === yearFilter);
  }

  res.json(results);
});

router.get('/stats', (req, res) => {
  console.log('📊 محاسبه آمار');
  const items = Array.from(mediaMap.values());

  const typeCount = {};
  let totalDuration = 0;
  let mostViewed = [...items].sort((a, b) => b.views - a.views).slice(0, 5);

  items.forEach(item => {
    typeCount[item.type] = (typeCount[item.type] || 0) + 1;
    totalDuration += item.duration || 0;
  });

  res.json({
    totalItems: items.length,
    typeCount,
    totalDuration,
    totalDurationFormatted: formatDuration(totalDuration),
    mostViewed,
  });
});

router.get('/:id', (req, res) => {
  const item = mediaMap.get(req.params.id);
  if (!item) {
    return res.status(404).json({ error: '❌ رسانه یافت نشد', fa: 'رسانه مورد نظر وجود ندارد.' });
  }
  console.log(`🔍 ارسال رسانه: ${req.params.id}`);
  res.json(item);
});

router.get('/:id/stream', (req, res) => {
  const item = mediaMap.get(req.params.id);
  if (!item) {
    return res.status(404).json({ error: '❌ رسانه یافت نشد', fa: 'رسانه مورد نظر وجود ندارد.' });
  }
  if (!item.file_url) {
    return res.status(400).json({ error: '❌ فایلی برای این رسانه وجود ندارد', fa: 'آدرس فایل تنظیم نشده است.' });
  }

  item.views = (item.views || 0) + 1;
  console.log(`▶️ پخش رسانه: ${item.title} (بازدید: ${item.views})`);
  res.redirect(302, item.file_url);
});

router.put('/:id', (req, res) => {
  const item = mediaMap.get(req.params.id);
  if (!item) {
    return res.status(404).json({ error: '❌ رسانه یافت نشد', fa: 'رسانه مورد نظر وجود ندارد.' });
  }

  const updatable = ['title', 'title_fa', 'year', 'genre', 'file_url', 'thumbnail_url', 'duration', 'quality', 'subtitles', 'metadata'];
  updatable.forEach(field => {
    if (req.body[field] !== undefined) {
      if (field === 'subtitles' || field === 'genre') {
        item[field] = req.body[field] || [];
      } else if (field === 'metadata') {
        item[field] = { ...item.metadata, ...req.body.metadata };
      } else {
        item[field] = req.body[field];
      }
    }
  });

  item.updated_at = new Date().toISOString();
  console.log(`✏️ رسانه به‌روزرسانی شد: ${item.title} (${req.params.id})`);
  res.json(item);
});

router.delete('/:id', async (req, res) => {
  const id = req.params.id;
  if (!mediaMap.has(id)) {
    return res.status(404).json({ error: '❌ رسانه یافت نشد', fa: 'رسانه مورد نظر وجود ندارد.' });
  }

  const item = mediaMap.get(id);
  const publicId = item.metadata?.cloudinary_public_id;
  if (publicId) {
    try {
      await deleteFile(publicId);
      console.log(`🗑️ فایل Cloudinary حذف شد: ${publicId}`);
    } catch (e) {
      console.error(`⚠️ خطا در حذف فایل Cloudinary: ${e.message}`);
    }
  }

  mediaMap.delete(id);
  console.log(`🗑️ رسانه حذف شد: ${id}`);
  res.json({ message: '✅ رسانه با موفقیت حذف شد', fa: 'رسانه با موفقیت حذف شد.' });
});

module.exports = { router, mediaMap };
