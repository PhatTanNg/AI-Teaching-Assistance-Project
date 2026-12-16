import 'dotenv/config';
import app from './app.js';
import { connectDB } from './libs/db.js';

const PORT = process.env.PORT || 5001;

const missing = ['MONGODB_CONNECTIONSTRING', 'ACCESS_TOKEN_SECRET'].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

connectDB().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
});
