# MARKETMIND

chcel by som spravit softver kde bude toto Trading Analyzer AI

Niečo medzi:

 TradingView

 Forex Factory

 Finviz

 MyFXBook

 ChatGPT

Všetko spojíš do jednej platformy.

Funkcie:

 AI makro analýza

 Fundament Score

 Currency Strength

 COT

 Sezónnosť

 AI Journal

 Supply & Demand analýza

 AI vytvorí obchodný plán

 AI upozorní na dôležité správy

 Dashboard pre funded účty

 
 Risk manager

Cena:

 Free: prvý mesiac zdarma

 Monthly: 79 €/mesiac

 Yearly: 899 €/rok (ušetríš 49 €)

 Lifetime: €1,997 one-time payment for lifetime access

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/fc8b39cc-fdc5-45d7-9a6d-6aab538e246c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

### Subscription access

Apply the existing database migrations including `0004_marketmind_access.sql` and `0005_lifetime_access.sql` before deploying this change. That migration seeds the single owner account from the SHA-256 hash of its Supabase user UUID. Confirm the owner can sign in to the target project before rollout. Each verified account can start one calendar month through Pricing. No card is requested for the trial and the site does not initiate a payment on trial expiry.

In Lovable Cloud configure the **server-only** environment variables `STRIPE_SECRET_KEY`, `STRIPE_MONTHLY_PRICE_ID` (EUR 79/month), `STRIPE_YEARLY_PRICE_ID` (EUR 899/year), `STRIPE_LIFETIME_PRICE_ID` (single payment of EUR 1,997), and `MARKETMIND_ORIGIN` (the HTTPS application origin). Enable Stripe Customer Portal for subscription management. In Stripe, register a webhook at `/api/stripe-webhook` with checkout.session.completed, invoice.paid, invoice.payment_failed, customer.subscription.created, customer.subscription.updated customer.subscription.deleted and charge.refunded. Set its signing secret as `STRIPE_WEBHOOK_SECRET` in Lovable Cloud.

Use Stripe test keys and test price IDs first. Verify owner access, an unsigned user, starting one trial, expiry, paid renewal, cancellation and signature rejection. In production, paid access is granted only for the configured price IDs after Stripe confirms a paid subscription invoice.
