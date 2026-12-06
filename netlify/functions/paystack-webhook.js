const crypto = require('crypto');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  const hash = crypto
    .createHmac('sha512', secret)
    .update(event.body)
    .digest('hex');

  if (hash !== event.headers['x-paystack-signature']) {
    return { statusCode: 401, body: 'Invalid signature' };
  }

  const payload = JSON.parse(event.body);
  if (payload.event !== 'charge.success') {
    return { statusCode: 200, body: 'Ignored' };
  }

  const reference = payload.data.reference;
  const check = await fetch(
    'https://api.paystack.co/transaction/verify/' + reference,
    { headers: { Authorization: 'Bearer ' + secret } }
  );
  const result = await check.json();
  const tx = result.data;

  if (
    !result.status ||
    tx.status !== 'success' ||
    tx.currency !== 'NGN' ||
    tx.amount < 500000
  ) {
    return { statusCode: 200, body: 'Payment not valid' };
  }

  await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      sender: { name: 'Your Brand', email: process.env.SENDER_EMAIL },
      to: [{ email: tx.customer.email }],
      subject: 'Your ebook is ready',
      htmlContent:
        '<p>Thank you for your purchase!</p>' +
        '<p><a href="' + process.env.EBOOK_LINK + '">Download your ebook</a></p>' +
        '<p>Payment reference: ' + reference + '</p>'
    })
  });

  return { statusCode: 200, body: 'OK' };
};
