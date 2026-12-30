import { type EventEmitter, requireNativeModule } from 'expo';

type Frame = { id: string; type: 'open' | 'data' | 'error' | 'close'; data?: string };

interface Transport extends EventEmitter<{ socket: (frame: Frame) => void }> {
  fingerprint(origin: string): Promise<string>;
  request(url: string, pin: string, headers: Record<string, string>, body: string | null):
    Promise<{ status: number; body: string }>;
  open(id: string, url: string, pin: string, cookie: string): Promise<void>;
  keepShellAlive(id: string): Promise<void>;
  send(id: string, data: string): Promise<void>;
  close(id: string): Promise<void>;
}

export const transport = requireNativeModule<Transport>('PveTransport');
