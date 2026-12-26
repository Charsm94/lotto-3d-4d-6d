import type { Ticket } from '../types';
import {
  PHILIPPINE_TIME_ZONE,
  formatMoney,
  getGameLabelForNumberLength,
  getTicketBets,
} from '../storage';

interface TicketReceiptPrintProps {
  ticket: Ticket | null;
  isDuplicate: boolean;
  printedAt: string;
}

export function TicketReceiptPrint({
  ticket,
  isDuplicate,
  printedAt,
}: TicketReceiptPrintProps) {
  if (!ticket) return null;

  const bets = getTicketBets(ticket);
  const formattedPrintedTime = (() => {
    try {
      const d = new Date(printedAt);
      if (Number.isNaN(d.getTime())) return printedAt;
      return `${d.toLocaleString('en-PH', {
        timeZone: PHILIPPINE_TIME_ZONE,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })} PHT`;
    } catch {
      return printedAt;
    }
  })();

  return (
    <div
      id="print-receipt-root"
      aria-hidden="true"
      className="hidden font-mono text-black"
    >
      <div className="mx-auto w-full max-w-[300px] border border-dashed border-black p-4 text-xs leading-relaxed">
        {isDuplicate && (
          <div className="mb-3 border-2 border-black py-1.5 text-center text-base font-bold tracking-[0.22em]">
            DUPLICATE
          </div>
        )}

        <div className="text-center">
          <p className="text-base font-bold tracking-wide">LOTTERY TICKET</p>
          <p className="text-[11px]">
            {isDuplicate ? 'DUPLICATE COPY (1 OF 1)' : 'ORIGINAL COPY'}
          </p>
        </div>

        <div className="my-2.5 border-t border-dashed border-black" />

        <div className="space-y-1 text-[11px] tabular-nums">
          <div className="flex justify-between gap-2">
            <span>Ticket ID:</span>
            <span className="font-bold">{ticket.id}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Date:</span>
            <span>{ticket.date}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Draw Time:</span>
            <span className="font-bold">{ticket.drawTime ?? '—'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Buyer:</span>
            <span className="truncate font-bold">{ticket.buyerName}</span>
          </div>
          {ticket.buyerPhone ? (
            <div className="flex justify-between gap-2">
              <span>Phone:</span>
              <span>{ticket.buyerPhone}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <span>Status:</span>
            <span className="font-bold">{ticket.status}</span>
          </div>
        </div>

        <div className="my-2.5 border-t border-dashed border-black" />

        <div className="mb-1 flex justify-between text-[11px] font-bold">
          <span>NUMBER (GAME)</span>
          <span>AMOUNT</span>
        </div>

        <div className="space-y-1 text-xs tabular-nums">
          {bets.map((bet) => {
            const game = getGameLabelForNumberLength(bet.chosenNumber.length);
            return (
              <div key={bet.id} className="flex justify-between gap-2">
                <span>
                  <strong className="text-sm">{bet.chosenNumber}</strong>{' '}
                  <span className="text-[10px]">({game})</span>
                </span>
                <span className="font-bold">{formatMoney(bet.amount)}</span>
              </div>
            );
          })}
        </div>

        <div className="my-2.5 border-t border-dashed border-black" />

        <div className="flex justify-between text-sm font-bold tabular-nums">
          <span>TOTAL ({bets.length} {bets.length === 1 ? 'bet' : 'bets'})</span>
          <span>{formatMoney(ticket.amount)}</span>
        </div>

        <div className="my-2.5 border-t border-dashed border-black" />

        <p className="text-center text-[10px]">Printed: {formattedPrintedTime}</p>
        <p className="mt-1 text-center text-[11px] font-bold">
          {ticket.status === 'Voided'
            ? 'VOIDED TICKET'
            : 'Good Luck! Keep this receipt.'}
        </p>

        {isDuplicate && (
          <div className="mt-3 border-2 border-black py-1 text-center text-sm font-bold tracking-[0.22em]">
            DUPLICATE
          </div>
        )}
      </div>
    </div>
  );
}
