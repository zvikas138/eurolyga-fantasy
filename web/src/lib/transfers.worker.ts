// Mainų paieška atskirame sraute, kad ilga paieška (pvz. 11 mainų) nestabdytų sąsajos.
import { suggestTransfers } from "./transfers";

self.onmessage = (e: MessageEvent) => {
  const { id, opts } = e.data;
  const plans = suggestTransfers(opts);
  (self as unknown as Worker).postMessage({ id, plans });
};
