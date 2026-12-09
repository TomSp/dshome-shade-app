export const DSS_ADDRESS_KEY = 'dshome-shade.dss-address';
export const DSS_PORT = 8080;

export function isIpv4Address(address: string): boolean {
  const octets = address.split('.');
  return octets.length === 4 && octets.every((octet) => {
    const value = Number(octet);
    return Number.isInteger(value) && value >= 0 && value <= 255 && String(value) === octet;
  });
}
