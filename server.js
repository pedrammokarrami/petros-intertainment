require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const { router, items } = require('./routes/analyze');
const { router: mediaRouter, mediaMap } = require('./routes/media');

const app = express();
const PORT = process.env.PORT || 3001;
const startTime = Date.now();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', router);
app.use('/api/media', mediaRouter);

app.get('/api/health', (req, res) => {
  const model = process.env.OPENROUTER_API_KEY ? 'liquid/lfm-2.5-1.2b-instruct:free' : 'تنظیم نشده';
  console.log('💚 درخواست وضعیت سلامت دریافت شد');
  res.json({
    status: 'ok',
    model,
    itemCount: items.size,
    mediaCount: mediaMap.size,
    uptime: Math.floor((Date.now() - startTime) / 1000),
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 سرور Petros Entertainment API روی پورت ${PORT} راه‌اندازی شد`);
  console.log(`🌐 داشبورد: http://localhost:${PORT}`);
  console.log(`📋 وضعیت سلامت: http://localhost:${PORT}/api/health`);
});
