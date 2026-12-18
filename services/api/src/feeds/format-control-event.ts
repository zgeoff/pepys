import { formatOffset } from './format-offset.ts';

interface ControlEvent {
  batch: number;
  upToDate: boolean;
  closed: boolean;
  cursor: string;
}

// A closed stream sends no cursor.
export function formatControlEvent(control: ControlEvent): string {
  const body = {
    streamNextOffset: formatOffset(control.batch),
    ...(control.closed ? { streamClosed: true } : { streamCursor: control.cursor }),
    ...(control.upToDate ? { upToDate: true } : {}),
  };

  return `event: control\ndata:${JSON.stringify(body)}\n\n`;
}
