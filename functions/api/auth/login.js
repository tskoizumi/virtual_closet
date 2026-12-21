import { authHandler, login } from '../../../lib/auth.js';

// ログイン: { email, password } → { email, name, syncKey }
export const onRequestPost = authHandler((db, body) => login(db, body));
