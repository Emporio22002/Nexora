module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      message: 'NEXORA image endpoint is alive.',
      tokenConfigured: Boolean(token),
      accountConfigured: Boolean(accountId)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Use POST.' });
  }

  if (!token || !accountId) {
    return res.status(500).json({ error: 'Image generation is not configured.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  const prompt = String(body.prompt || '').trim().slice(0, 1500);
  if (prompt.length < 5) {
    return res.status(400).json({ error: 'Please provide a prompt first.' });
  }

  const model = '@cf/black-forest-labs/flux-1-schnell';

  try {
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(accountId.trim()) + '/ai/run/' + model;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token.trim(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ prompt: prompt })
    });

    const contentType = response.headers.get('content-type') || '';

    if (contentType.indexOf('application/json') !== -1) {
      const data = await response.json();

      if (!response.ok || data.success === false) {
        const first = data.errors && data.errors[0];
        const detail = first ? (first.message || JSON.stringify(first)) : ('HTTP ' + response.status);
        return res.status(502).json({
          error: 'The image generator is unavailable right now. Please try again.',
          detail: String(detail).slice(0, 200)
        });
      }

      const image = (data.result && data.result.image) || data.image;
      if (!image) {
        return res.status(502).json({
          error: 'The image generator returned an empty answer. Please try again.'
        });
      }

      return res.status(200).json({
        image: 'data:image/jpeg;base64,' + image,
        model: model
      });
    }

    if (!response.ok) {
      return res.status(502).json({
        error: 'The image generator is unavailable right now. Please try again.',
        detail: 'HTTP ' + response.status
      });
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const type = contentType || 'image/png';
    return res.status(200).json({
      image: 'data:' + type + ';base64,' + buffer.toString('base64'),
      model: model
    });
  } catch (err) {
    return res.status(502).json({
      error: 'Could not reach the image generator. Please try again.',
      detail: String(err && err.message ? err.message : err).slice(0, 200)
    });
  }
};
