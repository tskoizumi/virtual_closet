import { authHandler, signup } from '../../../lib/auth.js';

// 新規登録: { email, name, password } → { email, name, syncKey }
export const onRequestPost = authHandler((db, body) => signup(db, body));
