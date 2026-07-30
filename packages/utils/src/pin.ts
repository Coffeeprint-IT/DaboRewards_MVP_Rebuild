const WEAK_PINS = new Set([
  '000000', '111111', '222222', '333333', '444444',
  '555555', '666666', '777777', '888888', '999999',
  '123456', '234567', '345678', '456789', '654321',
  '012345', '987654', '000123', '999000',
]);

export function isWeakPIN(pin: string): boolean {
  return WEAK_PINS.has(pin);
}

export function generateSecurePIN(): string {
  let pin: string;
  do {
    pin = Math.floor(Math.random() * 1_000_000).toString().padStart(6, '0');
  } while (isWeakPIN(pin));
  return pin;
}
