import mongoose from 'mongoose';

export async function connectDatabase(uri) {
  const connectionString = uri || process.env.MONGODB_URI;
  if (!connectionString) {
    throw new Error('MONGODB_URI is not configured. Set it in the server environment to connect MongoDB Atlas.');
  }
  if (!/^mongodb(?:\+srv)?:\/\//i.test(connectionString)) {
    throw new Error('MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme.');
  }
  if (/<[^>]+>/.test(connectionString)) {
    throw new Error('MONGODB_URI contains an unfilled placeholder. Replace the Atlas connection-string placeholders.');
  }

  mongoose.set('strictQuery', true);
  mongoose.set('bufferCommands', false);
  await mongoose.connect(connectionString, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
    maxPoolSize: 10,
    autoIndex: process.env.NODE_ENV !== 'production',
  });
  if (process.env.NODE_ENV === 'production') {
    await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
  }
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
