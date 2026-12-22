import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { MongoClient } from 'mongodb';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import loginRouter from './routes/login.js';
import registerRouter from './routes/register.js';
import usersRouter from './routes/users.js';
import contactsRouter from './routes/contacts.js';
import messagesRouter from './routes/messages.js';
import translateRoutes from './routes/translate.routes.js';
import passwordRoutes from './routes/password.js' 
import { socketManager } from './managers/socketManager.js';

const app = express();
const httpServer = createServer(app);

// Orígenes permitidos (web, desarrollo y apps móviles Capacitor)
const allowedOrigins = [
  ...new Set(
    [
      process.env.FRONTEND_URL,
      'https://razemconnect.vercel.app',
      'http://localhost:3000',
      'http://localhost:5173',
      'capacitor://localhost', // app iOS (Capacitor)
      'ionic://localhost',     // por si acaso
      'http://localhost'       // app Android (Capacitor)
    ].filter(Boolean)
  )
];

const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || 'https://razemcontent.vercel.app/',
    origin: allowedOrigins,
    credentials: true
  },
  path: '/socket.io/',
  allowEIO3: true,
  pingTimeout: 60000,
  pingInterval: 25000
});

app.locals.io = io;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'https://razemcontent.vercel.app/',
    credentials: true
  })
);

app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.json());

app.use('/api', loginRouter);
app.use('/api', registerRouter);
app.use('/api', usersRouter);
app.use('/api', contactsRouter);
app.use('/api', messagesRouter);
app.use('/api', translateRoutes);
app.use('/api', passwordRoutes); 

socketManager(io);

async function connectDB() {
  if (!process.env.MongoURI) {
    throw new Error('Falta MongoURI en el .env');
  }

  const client = new MongoClient(process.env.MongoURI);
  await client.connect();

  app.locals.db = client.db('razem_chat');

  console.log('✅ Connected to MongoDB');
}

const PORT = process.env.PORT || 3000;

connectDB()
  .then(() => {
    httpServer.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`🌐 Translator URL: ${process.env.TRANSLATOR_URL || 'http://127.0.0.1:8000'}`);
    });
  })
  .catch((error) => {
    console.error('❌ MongoDB connection error:', error);
    process.exit(1);
  });

export default app;