# Security

- Passwords are hashed with scrypt; sessions are HttpOnly cookies with hashed
  tokens at rest.
- Password recovery sends a real e-mail through SMTP and never returns the
  token to the browser. Without SMTP configured, recovery fails visibly.
- Payment webhooks (Stripe, Mercado Pago) verify HMAC signatures before any
  plan change. Without a provider configured, checkout fails visibly.
- Report issues privately to the repository owner.
