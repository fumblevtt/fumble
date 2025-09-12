import cors from 'cors';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import { Server, type Socket } from 'socket.io';
import { DatabaseContext } from './database';

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT ?? 5174);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';

app.use(cors({ origin: CORS_ORIGIN }));
app.get('/health', (_req: Request, res: Response) => res.json({ ok: true }));

const io = new Server(server, { cors: { origin: CORS_ORIGIN } });

const dbContext = DatabaseContext.getInstance();

// Types
interface ChatMessage {
  id: string;
  username: string;
  message: string;
  timestamp: number;
}
interface SceneData {
  elements: any[]; // refine with ExcalidrawElement[] if you add the type package
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
}
interface RoomState {
  users: Set<string>;
  lastScene: SceneData | null;
}

const rooms: Map<string, RoomState> = new Map();

io.on('connection', (socket: Socket) => {
  socket.on('join-room', ({ roomId, username }: { roomId: string; username: string }) => {
    socket.join(roomId);
    if (!rooms.has(roomId)) rooms.set(roomId, { users: new Set(), lastScene: null });
    rooms.get(roomId)!.users.add(socket.id);

    const snapshot = rooms.get(roomId)!.lastScene;
    if (snapshot) socket.emit('scene:init', snapshot);

    socket.to(roomId).emit('presence:join', { id: socket.id, username });
  });

  socket.on('chat:message', ({ roomId, username, message }: { roomId: string; username: string; message: string }) => {
    const payload: ChatMessage = { id: socket.id, username, message, timestamp: Date.now() };
    io.to(roomId).emit('chat:message', payload);
  });

  socket.on('scene:update', ({ roomId, scene }: { roomId: string; scene: SceneData }) => {
    const r = rooms.get(roomId);
    if (r) r.lastScene = scene;
    socket.to(roomId).except(socket.id).emit('scene:update', scene);
  });

  socket.on(
    'scene:pointer',
    ({ roomId, pointer, username }: { roomId: string; pointer: { x: number; y: number }; username: string }) => {
      io.to(roomId).except(socket.id).emit('scene:pointer', {
        pointer,
        id: socket.id,
        username,
        timestamp: Date.now(),
      });
    },
  );

  socket.on('disconnecting', () => {
    for (const roomId of socket.rooms) {
      if (!rooms.has(roomId)) return;

      rooms.get(roomId)!.users.delete(socket.id);
      socket.to(roomId).emit('presence:leave', { id: socket.id });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});

