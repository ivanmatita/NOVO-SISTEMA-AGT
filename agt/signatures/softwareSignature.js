import { signPayload } from "../jwsService.js";
import { getSoftwareInfoDetail } from "../agtCompliance.js";

export const SOFTWARE_DETAIL = getSoftwareInfoDetail();

/**
 * Gera a assinatura do Software (SoftwareSignature) conforme dados oficiais configurados
 */
export function generateSoftwareSignature() {
  return signPayload(getSoftwareInfoDetail());
}
