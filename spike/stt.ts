// Deepgram Nova-3 streaming client, trimmed to what the spike needs: one
// channel, a chosen language ('multi' for code-switching), final transcripts.
// Written against @deepgram/sdk v5 (listen.v1.connect, "message" events
// discriminated by `type`, sendMedia / sendFinalize / sendCloseStream).

import { DeepgramClient as DeepgramSdk } from '@deepgram/sdk';

type ListenSocket = Awaited<ReturnType<DeepgramSdk['listen']['v1']['connect']>>;

export interface TranscriptChunk {
  startMs: number;
  endMs: number;
  text: string;
  isFinal: boolean;
}

interface ResultsPayload {
  is_final?: boolean;
  start?: number;
  duration?: number;
  channel?: { alternatives?: Array<{ transcript?: string }> };
}

export class DeepgramClient {
  private connection: ListenSocket | null = null;
  private transcriptHandlers: Array<(c: TranscriptChunk) => void> = [];
  private errorHandlers: Array<(e: Error) => void> = [];
  private readonly apiKey: string;
  private readonly language: string;

  constructor(apiKey: string, language = 'multi') {
    this.apiKey = apiKey;
    this.language = language;
  }

  async start(): Promise<void> {
    const dg = new DeepgramSdk({ apiKey: this.apiKey });
    // v5 takes boolean query options as strings.
    const conn = await dg.listen.v1.connect({
      model: 'nova-3',
      language: this.language,
      encoding: 'linear16',
      sample_rate: 16_000,
      channels: 1,
      interim_results: 'true',
      punctuate: 'true',
      smart_format: 'true',
    });
    this.connection = conn;
    conn.on('message', (msg) => {
      if (msg.type === 'Results') {
        const chunk = parse(msg);
        if (chunk) for (const h of this.transcriptHandlers) h(chunk);
      } else if (msg.type === 'Error') {
        this.emitError(new Error('Deepgram returned an error'));
      }
    });
    // Report the message only: the SDK's error event carries request headers.
    conn.on('error', (err) => this.emitError(new Error(err instanceof Error ? err.message : 'Deepgram socket error')));
    conn.connect();
    await conn.waitForOpen();
  }

  send(audio: Buffer): void {
    if (!this.connection) throw new Error('send() before start()');
    this.connection.sendMedia(audio);
  }

  async stop(): Promise<void> {
    const conn = this.connection;
    this.connection = null;
    if (!conn) return;
    try {
      conn.sendFinalize({ type: 'Finalize' });
      conn.sendCloseStream({ type: 'CloseStream' });
    } catch {
      // Already closed: nothing to flush.
    }
  }

  onTranscript(handler: (chunk: TranscriptChunk) => void): void {
    this.transcriptHandlers.push(handler);
  }

  onError(handler: (err: Error) => void): void {
    this.errorHandlers.push(handler);
  }

  private emitError(e: Error): void {
    for (const h of this.errorHandlers) h(e);
  }
}

function parse(raw: unknown): TranscriptChunk | null {
  const data = raw as ResultsPayload;
  const text = data.channel?.alternatives?.[0]?.transcript?.trim() ?? '';
  if (!text) return null;
  const start = data.start ?? 0;
  return {
    startMs: Math.round(start * 1000),
    endMs: Math.round((start + (data.duration ?? 0)) * 1000),
    text,
    isFinal: Boolean(data.is_final),
  };
}
