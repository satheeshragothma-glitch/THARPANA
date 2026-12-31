# Tharpana Live

Pages: `/` members, `/aachar.html` Aachar, `/organiser.html` organiser, `/policies.html` policies.

Keep these in Netlify under Environment variables, never in this repository:

- `AGORA_APP_CERTIFICATE`: the project's certificate from Agora
- `HOST_PASSWORD`: Aachar's password, 10 characters or more
- `ADMIN_PASSWORD`: organiser's password, 10 characters or more, different from Aachar's
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`: from Razorpay. Without them the app works with codes only

Redeploy after changing any of them.
