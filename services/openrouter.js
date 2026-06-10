require('dotenv').config();

async function analyzeWithAI(type, data) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('❌ کلید API اوپن‌روتر تنظیم نشده است. لطفاً OPENROUTER_API_KEY را در فایل .env قرار دهید.');
  }

  const systemPrompt = 'You are a media metadata expert. Always respond in valid JSON only. No markdown, no explanation. Use the input data to fill any missing fields. Never return null or empty string for title_fa — if not provided, translate the English title to Persian. Never return null or empty for title — use the input title if available.';

  const userPrompt = `Analyze this ${type} and return enriched metadata in JSON:
{
  title: string (use input title if available, never null or empty),
  title_fa: string (Persian title — translate from English title if not provided, never null or empty),
  description_fa: string (Persian description, 2-3 sentences),
  tags: string[],
  mood: string,
  genre: string,
  year: number (use input year if available, never null),
  recommended_for: string (Persian),
  quality_score: number (1-10),
  similar_titles: string[]
}
Input data: ${JSON.stringify(data)}`;

  console.log(`📤 ارسال درخواست به OpenRouter برای: ${type}`);

  const maxRetries = 3;
  let lastError;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = Math.min(2000 * Math.pow(2, attempt - 1), 10000);
      console.log(`⏳ تلاش مجدد ${attempt + 1} از ${maxRetries} پس از ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3001',
        'X-Title': 'Petros Entertainment API',
      },
      body: JSON.stringify({
        model: 'liquid/lfm-2.5-1.2b-instruct:free',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        max_tokens: 1000,
      }),
    });

    if (response.ok) {
      lastError = null;
      const result = await response.json();
      const content = result.choices[0]?.message?.content;

      if (!content) {
        throw new Error('❌ پاسخ OpenRouter خالی است.');
      }

      try {
        const cleanedContent = content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
        const parsed = JSON.parse(cleanedContent);

        if (!parsed.title_fa || !parsed.title_fa.trim()) {
          parsed.title_fa = data.title_fa || (data.title ? data.title : '');
        }
        if (!parsed.title || !parsed.title.trim()) {
          parsed.title = data.title || 'بدون عنوان';
        }
        if (parsed.year == null) {
          parsed.year = data.year || null;
        }

        return parsed;
      } catch (e) {
        throw new Error(`❌ خطای پردازش JSON: ${e.message}\nمتن خام: ${content}`);
      }
    }

    const errorText = await response.text();
    lastError = new Error(`❌ خطای OpenRouter (${response.status}): ${errorText}`);

    if (response.status !== 429 || attempt === maxRetries - 1) {
      throw lastError;
    }

    console.log(`⚠️ محدودیت نرخ (429)، تلاش مجدد...`);
  }

  throw lastError;
}

module.exports = { analyzeWithAI };
