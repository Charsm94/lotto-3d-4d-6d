import { useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  CheckCircle2,
  Printer,
  Usb,
  X,
} from 'lucide-react';
import {
  DEFAULT_PRINTER_LABEL,
  type ThermalPrinterConnection,
} from '../thermalPrinter';

interface PrinterControlCardProps {
  connection: ThermalPrinterConnection | null;
  isBusy: boolean;
  statusMessage: string;
  errorMessage: string;
  onConnectBluetooth: () => Promise<void>;
  onConnectUsb: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onTestPrint: () => Promise<void>;
}

export function PrinterControlCard({
  connection,
  isBusy,
  statusMessage,
  errorMessage,
  onConnectBluetooth,
  onConnectUsb,
  onDisconnect,
  onTestPrint,
}: PrinterControlCardProps) {
  const [showPicker, setShowPicker] = useState(false);

  const isConnected = Boolean(connection);
  const displayName = connection?.name?.toUpperCase().includes('XP')
    ? connection.name.toUpperCase()
    : DEFAULT_PRINTER_LABEL;

  return (
    <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isConnected
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Printer className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              58mm Thermal Printer (XP-P203A / XP-P300)
            </p>
            <p
              className={`text-sm font-bold tracking-tight ${
                isConnected ? 'text-emerald-800' : 'text-slate-800'
              }`}
            >
              {isConnected ? `CONNECTED TO ${displayName}` : 'NOT CONNECTED'}
              {connection ? (
                <span className="ml-2 text-xs font-semibold text-slate-500 uppercase">
                  ({connection.transport})
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isConnected ? (
            <button
              type="button"
              onClick={() => setShowPicker((prev) => !prev)}
              disabled={isBusy}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              CONNECT PRINTER
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowPicker(false);
                void onDisconnect();
              }}
              disabled={isBusy}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              DISCONNECT
            </button>
          )}

          <button
            type="button"
            onClick={() => void onTestPrint()}
            disabled={isBusy || !isConnected}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 whitespace-nowrap"
          >
            TEST PRINT
          </button>
        </div>
      </div>

      {/* Inline Bluetooth / USB selector */}
      {!isConnected && showPicker && (
        <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              void onConnectBluetooth();
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-4 text-sm font-semibold text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-50"
          >
            <Bluetooth className="h-4 w-4 shrink-0" aria-hidden="true" />
            Connect Bluetooth
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              void onConnectUsb();
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <Usb className="h-4 w-4 shrink-0" aria-hidden="true" />
            Connect USB / OTG
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && !errorMessage && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}
    </div>
  );
}
