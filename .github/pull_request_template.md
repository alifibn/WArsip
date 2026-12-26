## Summary

<!-- Briefly describe what changed and why this change is needed. -->

## Type of Change

- [ ] 🐛 Bug fix (`fix`) — fixes incorrect behavior
- [ ] ✨ New feature (`feat`) — adds new functionality
- [ ] 📝 Docs (`docs`) — documentation changes
- [ ] ♻️ Refactor — code restructuring without changing behavior
- [ ] 🎨 UI/Style — visual adjustments (Lexend / Neutral Elegance)

## Related Issue

<!-- e.g. Closes #12 / Refs #34 -->

## How to Test

<!-- Short steps to verify this change locally -->

1.
2.
3.

## Testing Checklist

- [ ] Backend runs cleanly on `http://localhost:3333` (`npm run dev` in `backend/`)
- [ ] Python microservice runs cleanly on `http://127.0.0.1:4444`
- [ ] Frontend runs cleanly on `http://localhost:8888` (`npm run dev` in `frontend/`)
- [ ] No errors in the browser console (F12) or the backend terminal
- [ ] UI verified in **Light Mode** and **Dark Mode**
- [ ] **Lexend** font and the **Neutral Elegance** aesthetic are preserved
- [ ] Frontend uses **plain JavaScript / JSX** (no TypeScript / `.ts` / `.tsx`)
- [ ] MySQL queries use prepared statements (`?`) and anti path traversal validation was not weakened
- [ ] WhatsApp chat history tables (`whatsapp_chats`, `whatsapp_messages`) are not modified or dropped

## Security Checklist (Required)

- [ ] No `.env` files are committed
- [ ] No WhatsApp auth sessions (`auth_info*`, `.wwebjs_auth*`) are committed
- [ ] No `storage/` / `uploads/` contents or real archive files are committed
- [ ] No credentials, tokens, server IPs, or personal phone numbers appear in the diff (use dummy `08123456789`)

## Notes for Reviewers

<!-- Anything reviewers should pay attention to, e.g. schema changes, migrations, or technical decisions. -->
