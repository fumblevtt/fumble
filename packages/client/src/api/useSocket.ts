import React, { RefObject } from 'react';
import { io, Socket } from 'socket.io-client';

const SERVER_URL = import.meta.env.VITE_SERVER_URL;

export function useSocket(): RefObject<Socket> {
  const socketRef = React.useRef<Socket>(io(SERVER_URL));

  return socketRef;
}

