import type { Ticket } from './types';
import {
  formatMoney,
  formatPhilippineDateTime,
  getGameLabelForNumberLength,
  getTicketBets,
} from './storage';

export const PRINTER_LINE_WIDTH = 32;
export const DEFAULT_PRINTER_LABEL = 'XP-P203A';
export const BLUETOOTH_FAIL_MSG = 'Bluetooth failed, try USB';
export const USB_FAIL_MSG = 'USB failed, try Bluetooth';
export const NOT_CONNECTED_SAVE_WARNING =
  'Printer not connected, ticket saved but not printed';

// Minimal ambient interfaces for Web Bluetooth & Web USB APIs
interface BtCharacteristicLike {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
}

interface BtServiceLike {
  getCharacteristics: () => Promise<BtCharacteristicLike[]>;
}

interface BtGattServerLike {
  connected: boolean;
  connect: () => Promise<BtGattServerLike>;
  disconnect: () => void;
  getPrimaryService: (service: string | number) => Promise<BtServiceLike>;
  getPrimaryServices?: () => Promise<BtServiceLike[]>;
}

interface BtDeviceLike {
  id: string;
  name?: string;
  gatt?: BtGattServerLike;
  addEventListener: (type: string, listener: () => void) => void;
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternates: UsbAlternateLike[];
  claimed: boolean;
}

interface UsbConfigurationLike {
  configurationValue: number;
  interfaces: UsbInterfaceLike[];
}

interface UsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: UsbConfigurationLike | null;
  configurations: UsbConfigurationLike[];
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (value: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (
    endpointNumber: number,
    data: BufferSource,
  ) => Promise<{ status: string }>;
}

type NavigatorWithHardware = Navigator & {
  bluetooth?: {
    requestDevice: (options: {
      filters?: { namePrefix?: string; services?: (string | number)[] }[];
      acceptAllDevices?: boolean;
      optionalServices?: (string | number)[];
    }) => Promise<BtDeviceLike>;
  };
  usb?: {
    requestDevice: (options: {
      filters: { classCode?: number; vendorId?: number }[];
    }) => Promise<UsbDeviceLike>;
  };
};

// Common BLE GATT service UUIDs used by Xprinter / 58mm thermal printers
const BT_PRINTER_SERVICES: (string | number)[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '00001101-0000-1000-8000-00805f9b34fb',
  0x18f0,
  0xff00,
];

// Common USB thermal printer vendor IDs (Xprinter, Epson, Rongta, generic)
const USB_PRINTER_FILTERS: { classCode?: number; vendorId?: number }[] = [
  { classCode: 7 }, // USB Printer Class
  { vendorId: 0x0483 }, // STMicro / Xprinter
  { vendorId: 0x1fc9 }, // NXP / Xprinter
  { vendorId: 0x0416 }, // Winbond / POS printers
  { vendorId: 0x1a86 }, // CH340 USB-Serial printers
  { vendorId: 0x04b8 }, // Epson-compatible ESC/POS
  { vendorId: 0x6868 }, // Generic 58mm thermal
  { vendorId: 0x28e9 }, // GD32 / Xprinter
];

export type PrinterTransport = 'bluetooth' | 'usb';

export interface ThermalPrinterConnection {
  transport: PrinterTransport;
  name: string;
  btDevice?: BtDeviceLike;
  btCharacteristic?: BtCharacteristicLike;
  usbDevice?: UsbDeviceLike;
  usbInterfaceNumber?: number;
  usbEndpointOut?: number;
}

const encoder = new TextEncoder();

// ESC/POS byte constants
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

const CMD_INIT = [ESC, 0x40]; // ESC @ - Initialize printer
const CMD_ALIGN_CENTER = [ESC, 0x61, 0x01]; // ESC a 1 - Center align
const CMD_BOLD_ON = [ESC, 0x45, 0x01]; // ESC E 1 - Bold on
const CMD_BOLD_OFF = [ESC, 0x45, 0x00]; // ESC E 0 - Bold off
const CMD_FONT_SMALL = [ESC, 0x4d, 0x01]; // ESC M 1 - Font B (small for 58mm)
const CMD_SIZE_NORMAL = [GS, 0x21, 0x00]; // GS ! 0 - Normal size
const CMD_SIZE_BIG = [GS, 0x21, 0x11]; // GS ! 17 - Double width & height
const CMD_CUT_PAPER = [GS, 0x56, 0x42, 0x00]; // GS V 66 0 - Feed & partial cut

function sanitizeAscii(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Wraps text strictly to max 32 characters per line for 58mm thermal paper.
 */
export function wrapLine32(text: string, maxLen = PRINTER_LINE_WIDTH): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [''];
  if (clean.length <= maxLen) return [clean];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxLen) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxLen) {
        lines.push(word.slice(i, i + maxLen));
      }
      continue;
    }

    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxLen) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class EscPosBuilder {
  private bytes: number[] = [];

  raw(cmds: number[]): this {
    this.bytes.push(...cmds);
    return this;
  }

  init(): this {
    return this.raw(CMD_INIT);
  }

  center(): this {
    return this.raw(CMD_ALIGN_CENTER);
  }

  fontSmall(): this {
    return this.raw(CMD_FONT_SMALL).raw(CMD_SIZE_NORMAL);
  }

  sizeBig(): this {
    return this.raw(CMD_SIZE_BIG);
  }

  sizeNormal(): this {
    return this.raw(CMD_SIZE_NORMAL);
  }

  bold(on: boolean): this {
    return this.raw(on ? CMD_BOLD_ON : CMD_BOLD_OFF);
  }

  line(text: string): this {
    const wrapped = wrapLine32(text);
    for (const part of wrapped) {
      const encoded = encoder.encode(part);
      for (let i = 0; i < encoded.length; i += 1) {
        this.bytes.push(encoded[i]);
      }
      this.bytes.push(LF);
    }
    return this;
  }

  blank(count = 1): this {
    for (let i = 0; i < count; i += 1) {
      this.bytes.push(LF);
    }
    return this;
  }

  cut(): this {
    return this.blank(2).raw(CMD_CUT_PAPER);
  }

  build(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

function formatPrintTimestamp(iso: string): string {
  return formatPhilippineDateTime(iso);
}

/**
 * Builds the 58mm ESC/POS payload for a ticket receipt.
 */
export function buildTicketEscPos(
  ticket: Ticket,
  options: {
    printCount: number;
    printedAt: string;
    cashierName?: string;
  },
): Uint8Array {
  const bets = getTicketBets(ticket);
  const drawLabel = `${ticket.date}${ticket.drawTime ? ` ${ticket.drawTime}` : ''}`;
  const isReprint = options.printCount >= 2;
  const cashier = options.cashierName?.trim() || 'Agent';

  const b = new EscPosBuilder();
  b.init();
  b.center();
  b.fontSmall();

  // Header
  b.bold(true);
  b.line('SERBILAHAT');
  b.bold(false);
  b.line('Palina, Matina, Davao City');
  b.blank(1);

  // Ticket Number (Bold)
  b.bold(true);
  b.line(`TicketNo: ${ticket.id}`);
  b.bold(false);

  b.line(`Draw: ${drawLabel}`);

  // Bets
  bets.forEach((bet, idx) => {
    const game = getGameLabelForNumberLength(bet.chosenNumber.length) || 'Draw';
    if (bets.length > 1) {
      b.line(`-- Bet ${idx + 1} --`);
    }
    b.line(`Game: ${game}`);
    b.line('BetType: Straight');
    b.bold(true);
    b.line(`Combination: ${bet.chosenNumber}`);
    b.bold(false);
    b.line(`Amount: ${formatMoney(bet.amount)}`);
  });

  b.line(`Total: ${formatMoney(ticket.amount)}`);
  b.blank(1);

  b.line(`Printed: ${formatPrintTimestamp(options.printedAt)}`);
  b.line(`Cashier: ${cashier}`);

  if (isReprint) {
    b.blank(1);
    b.bold(true);
    b.sizeBig();
    b.line('* RE-PRINT COPY *');
    b.sizeNormal();
    b.fontSmall();
    b.bold(false);
  }

  b.blank(1);
  b.line('Thank you! Good Luck!');
  b.line('Keep this ticket.');
  b.line('Cut here');
  b.cut();

  return b.build();
}

/**
 * Builds the 58mm ESC/POS payload for TEST PRINT.
 */
export function buildTestPrintEscPos(
  printerName: string,
  transport: PrinterTransport,
): Uint8Array {
  const b = new EscPosBuilder();
  b.init();
  b.center();
  b.fontSmall();

  b.bold(true);
  b.line('SERBILAHAT');
  b.bold(false);
  b.line('Palina, Matina, Davao City');
  b.blank(1);

  b.bold(true);
  b.line('*** TEST PRINT ***');
  b.bold(false);
  b.line(`Printer: ${printerName}`);
  b.line(`Mode: ${transport.toUpperCase()}`);
  b.line('Paper: 58mm / 32 chars');
  b.line(`Printed: ${formatPrintTimestamp(new Date().toISOString())}`);
  b.blank(1);

  b.line('Printer is ready.');
  b.line('Thank you! Good Luck!');
  b.line('Cut here');
  b.cut();

  return b.build();
}

/**
 * Connects to Xprinter XP-P203A / XP-P300 via Web Bluetooth API.
 */
export async function connectBluetoothPrinter(
  onDisconnected?: () => void,
): Promise<ThermalPrinterConnection> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.bluetooth) {
    throw new Error(BLUETOOTH_FAIL_MSG);
  }

  try {
    let device: BtDeviceLike;
    try {
      device = await nav.bluetooth.requestDevice({
        filters: [
          { namePrefix: 'XP-' },
          { namePrefix: 'Xprinter' },
          { namePrefix: 'Printer' },
          { namePrefix: 'POS' },
          { namePrefix: 'BT' },
        ],
        optionalServices: BT_PRINTER_SERVICES,
      });
    } catch {
      // Retry allowing all Bluetooth devices if printer uses custom advertised name
      device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BT_PRINTER_SERVICES,
      });
    }

    if (!device.gatt) {
      throw new Error(BLUETOOTH_FAIL_MSG);
    }

    if (onDisconnected) {
      device.addEventListener('gattserverdisconnected', onDisconnected);
    }

    const server = await device.gatt.connect();
    let writableChar: BtCharacteristicLike | null = null;

    // Try known thermal printer services first
    for (const serviceId of BT_PRINTER_SERVICES) {
      try {
        const service = await server.getPrimaryService(serviceId);
        const chars = await service.getCharacteristics();
        for (const ch of chars) {
          if (ch.properties.writeWithoutResponse || ch.properties.write) {
            writableChar = ch;
            break;
          }
        }
        if (writableChar) break;
      } catch {
        // Service not exposed by this device; try next
      }
    }

    // Fallback: enumerate all primary services if available
    if (!writableChar && server.getPrimaryServices) {
      try {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties.writeWithoutResponse || ch.properties.write) {
              writableChar = ch;
              break;
            }
          }
          if (writableChar) break;
        }
      } catch {
        // Ignore fallback failure
      }
    }

    if (!writableChar) {
      server.disconnect();
      throw new Error(BLUETOOTH_FAIL_MSG);
    }

    return {
      transport: 'bluetooth',
      name: device.name?.trim() || DEFAULT_PRINTER_LABEL,
      btDevice: device,
      btCharacteristic: writableChar,
    };
  } catch {
    throw new Error(BLUETOOTH_FAIL_MSG);
  }
}

/**
 * Connects to Xprinter XP-P203A / XP-P300 via Web USB API (cable / OTG).
 */
export async function connectUsbPrinter(): Promise<ThermalPrinterConnection> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.usb) {
    throw new Error(USB_FAIL_MSG);
  }

  try {
    let device: UsbDeviceLike;
    try {
      device = await nav.usb.requestDevice({
        filters: USB_PRINTER_FILTERS,
      });
    } catch {
      device = await nav.usb.requestDevice({ filters: [] });
    }

    if (!device.opened) {
      await device.open();
    }

    if (!device.configuration) {
      const configValue = device.configurations[0]?.configurationValue ?? 1;
      await device.selectConfiguration(configValue);
    }

    const interfaces = device.configuration?.interfaces ?? [];
    let selectedInterface = -1;
    let endpointOut = -1;

    // Prefer USB Printer Class (7) with OUT endpoint
    for (const iface of interfaces) {
      const alt = iface.alternates.find((a) =>
        a.endpoints.some((ep) => ep.direction === 'out'),
      );
      if (!alt) continue;
      if (alt.interfaceClass === 7) {
        const outEp = alt.endpoints.find((ep) => ep.direction === 'out');
        if (outEp) {
          selectedInterface = iface.interfaceNumber;
          endpointOut = outEp.endpointNumber;
          break;
        }
      }
    }

    // Fallback to any interface with an OUT endpoint
    if (selectedInterface === -1) {
      for (const iface of interfaces) {
        const alt = iface.alternates.find((a) =>
          a.endpoints.some((ep) => ep.direction === 'out'),
        );
        const outEp = alt?.endpoints.find((ep) => ep.direction === 'out');
        if (outEp) {
          selectedInterface = iface.interfaceNumber;
          endpointOut = outEp.endpointNumber;
          break;
        }
      }
    }

    if (selectedInterface === -1 || endpointOut === -1) {
      throw new Error(USB_FAIL_MSG);
    }

    await device.claimInterface(selectedInterface);

    return {
      transport: 'usb',
      name: device.productName?.trim() || DEFAULT_PRINTER_LABEL,
      usbDevice: device,
      usbInterfaceNumber: selectedInterface,
      usbEndpointOut: endpointOut,
    };
  } catch {
    throw new Error(USB_FAIL_MSG);
  }
}

export async function disconnectThermalPrinter(
  conn: ThermalPrinterConnection | null,
): Promise<void> {
  if (!conn) return;
  try {
    if (conn.transport === 'bluetooth' && conn.btDevice?.gatt?.connected) {
      conn.btDevice.gatt.disconnect();
    }
    if (conn.transport === 'usb' && conn.usbDevice) {
      if (typeof conn.usbInterfaceNumber === 'number') {
        try {
          await conn.usbDevice.releaseInterface(conn.usbInterfaceNumber);
        } catch {
          // Ignore release error
        }
      }
      if (conn.usbDevice.opened) {
        await conn.usbDevice.close();
      }
    }
  } catch {
    // Ignore disconnect cleanup errors
  }
}

/**
 * Sends raw ESC/POS bytes to the connected Bluetooth or USB printer.
 */
export async function sendEscPos(
  conn: ThermalPrinterConnection,
  payload: Uint8Array,
): Promise<void> {
  if (conn.transport === 'bluetooth') {
    const ch = conn.btCharacteristic;
    if (!ch || !conn.btDevice?.gatt?.connected) {
      throw new Error(BLUETOOTH_FAIL_MSG);
    }
    try {
      // Send in small MTU-safe chunks for Xprinter BLE modules
      const chunkSize = 20;
      for (let offset = 0; offset < payload.length; offset += chunkSize) {
        const chunk = payload.slice(offset, offset + chunkSize);
        if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) {
          await ch.writeValueWithoutResponse(chunk);
        } else {
          await ch.writeValue(chunk);
        }
      }
      return;
    } catch {
      throw new Error(BLUETOOTH_FAIL_MSG);
    }
  }

  // USB transport
  if (!conn.usbDevice?.opened || typeof conn.usbEndpointOut !== 'number') {
    throw new Error(USB_FAIL_MSG);
  }
  try {
    const usbData = new Uint8Array(payload.byteLength);
    usbData.set(payload);
    const result = await conn.usbDevice.transferOut(
      conn.usbEndpointOut,
      usbData,
    );
    if (result.status !== 'ok') {
      throw new Error(USB_FAIL_MSG);
    }
  } catch {
    throw new Error(USB_FAIL_MSG);
  }
}
