const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { analyzeWithAI } = require('../services/openrouter');

const router = express.Router();
const items = new Map();

router.post('/analyze', async (req, res) => {
  console.log('📥 دریافت درخواست تحلیل جدید');

  const { type, data } = req.body;

  if (!type || !data) {
    return res.status(400).json({
      error: '❌ لطفاً نوع محتوا (type) و داده‌های ورودی (data) را ارسال کنید.',
      fa: 'نوع محتوا و داده‌های ورودی الزامی هستند.',
    });
  }

  const validTypes = ['movie', 'music', 'podcast'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({
      error: `❌ نوع محتوا "${type}" معتبر نیست. گزینه‌های مجاز: ${validTypes.join(', ')}`,
      fa: `نوع "${type}" پشتیبانی نمی‌شود.`,
    });
  }

  try {
    const enriched = await analyzeWithAI(type, data);
    const id = uuidv4();
    const timestamp = new Date().toISOString();

    const record = { id, original: { type, data }, enriched, timestamp };
    items.set(id, record);

    console.log(`✅ آیتم با موفقیت تحلیل شد: ${enriched.title || 'بدون عنوان'} (آیدی: ${id})`);

    res.json(record);
  } catch (error) {
    console.error(`❌ خطا در تحلیل: ${error.message}`);
    res.status(500).json({
      error: `❌ خطا در ارتباط با OpenRouter`,
      fa: 'متأسفانه در ارتباط با هوش مصنوعی مشکلی پیش آمد. لطفاً بعداً دوباره تلاش کنید.',
      details: error.message,
    });
  }
});

router.get('/items', (req, res) => {
  console.log('📋 ارسال لیست تمام آیتم‌ها');
  res.json(Array.from(items.values()));
});

router.get('/items/:id', (req, res) => {
  const item = items.get(req.params.id);
  if (!item) {
    return res.status(404).json({
      error: '❌ آیتم یافت نشد',
      fa: 'آیتم مورد نظر در حافظه وجود ندارد.',
    });
  }
  console.log(`🔍 ارسال آیتم: ${req.params.id}`);
  res.json(item);
});

router.delete('/items/:id', (req, res) => {
  const id = req.params.id;
  if (!items.has(id)) {
    return res.status(404).json({
      error: '❌ آیتم یافت نشد',
      fa: 'آیتم مورد نظر در حافظه وجود ندارد.',
    });
  }
  items.delete(id);
  console.log(`🗑️ آیتم حذف شد: ${id}`);
  res.json({ message: '✅ آیتم با موفقیت حذف شد', fa: 'آیتم با موفقیت حذف شد.' });
});

module.exports = { router, items };
