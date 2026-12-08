/**
 * Whether to offer the Indian business formats (GSTIN, PAN, IFSC, UPI) on a
 * business's details: the business works in rupees, or this phone is set to India.
 * The phone alone was the old rule, so an INR business opened on a phone set to
 * another region could never add its GSTIN; the phone clause stays so nothing
 * that showed before disappears.
 */
export function indianFormats(currency: string | null | undefined, deviceIndia: boolean): boolean {
  return currency === 'INR' || deviceIndia;
}
