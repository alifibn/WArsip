import { useEffect } from 'react';
import { installMark, syncMark } from '../../lib/attribution';

/** Lapisan identitas sudut workspace (dipasang sekali di root aplikasi). */
export function AttributionLayer() {
  useEffect(() => {
    let dispose = installMark();
    const verify = () => {
      if (!document.getElementById('ayl-mark-4c1e')) dispose = installMark();
      else syncMark();
    };
    const timer = window.setInterval(verify, 4000);
    return () => {
      window.clearInterval(timer);
      dispose?.();
    };
  }, []);

  return null;
}
