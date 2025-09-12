import { io, Socket } from 'socket.io-client';
import { create } from 'zustand';

interface SocketState {
  socket: Socket;
}

const SERVER_URL = import.meta.env.VITE_SERVER_URL;

export const useSocketStore = create<SocketState>()(set => ({
  socket: io(SERVER_URL),
}));

