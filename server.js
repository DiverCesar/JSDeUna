import dotenv from 'dotenv';
import app from './src/app.js';
import { connectToDatabase, seedDatabase } from './src/db/index.js';

dotenv.config();

const port = Number(process.env.PORT || 3000);

try {
  await connectToDatabase();
  await seedDatabase();
  app.listen(port, () => {
    console.log(`Deuna API running on http://localhost:${port}`);
  });
} catch (error) {
  console.error('Failed to start app:', error.message);
  process.exit(1);
}
