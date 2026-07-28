// LabSCim ADR algorithm — ChirpStack v4 JS ADR plugin.
//
// This is a faithful port of the ChirpStack v3 network-server Go plugin
// `github.com/glmoritz/labscimadr` (src/main.go, commit ac5a749, 2021-08-23),
// which itself is brocaar's stock v3 default ADR handler
// (chirpstack-network-server/v3 internal/adr/default.go @ v3.14.0) with ONE
// logic change: the SNR used to compute the rate/power margin is the MEAN of
// the per-packet SNR over uplinks sent at the current TxPowerIndex
// (getMeanSNR), instead of the stock MAX over history (getMaxSNR).
//
// It is the "Modified ADR" behind the paper's `LoRaOnlyADR` result. Wire it in
// via chirpstack.toml:  [network] adr_plugins = ["/etc/chirpstack/adr_labscim.js"]

export function id() {
  return "labscimadr";
}

export function name() {
  return "LabSCim ADR algorithm";
}

export function handle(req) {
  // Default response = current device state.
  let resp = {
    dr: req.dr,
    txPowerIndex: req.txPowerIndex,
    nbTrans: req.nbTrans,
  };

  // If ADR is disabled, return current values.
  if (!req.adr) {
    return resp;
  }

  // Lower the DR only if it exceeds the max. allowed DR.
  if (req.dr > req.maxDr) {
    resp.dr = req.maxDr;
  }

  // Set the new NbTrans.
  resp.nbTrans = getNbTrans(req.nbTrans, getPacketLossPercentage(req));

  if (getHistoryCount(req) > requiredHistoryCount()) {
    // Calculate the number of 'steps'.
    const snrM = getMeanSNR(req); // <-- the modification: MEAN (not max) SNR
    const snrMargin = snrM - req.requiredSnrForDr - req.installationMargin;
    const nStep = Math.trunc(snrMargin / 3); // Go int() truncates toward zero

    const ideal = getIdealTxPowerIndexAndDR(
      nStep,
      resp.txPowerIndex,
      resp.dr,
      req.maxTxPowerIndex,
      req.maxDr
    );
    resp.txPowerIndex = ideal.txPowerIndex;
    resp.dr = ideal.dr;
  }

  return resp;
}

function pktLossRateTable() {
  return [
    [1, 1, 2],
    [1, 2, 3],
    [2, 3, 3],
    [3, 3, 3],
  ];
}

// getMeanSNR returns the mean of the per-packet MaxSNR over uplinks sent at the
// current TxPowerIndex. This is the LabSCim modification (stock used getMaxSNR).
function getMeanSNR(req) {
  let sumSNR = 0;
  let countSNR = 0;
  for (const m of req.uplinkHistory) {
    if (req.txPowerIndex === m.txPowerIndex) {
      sumSNR = sumSNR + m.maxSnr;
      countSNR = countSNR + 1;
    }
  }
  return sumSNR / countSNR;
}

// getHistoryCount returns the history count with equal TxPowerIndex.
function getHistoryCount(req) {
  let count = 0;
  for (const uh of req.uplinkHistory) {
    if (req.txPowerIndex === uh.txPowerIndex) {
      count++;
    }
  }
  return count;
}

function requiredHistoryCount() {
  return 10;
}

function getIdealTxPowerIndexAndDR(nStep, txPowerIndex, dr, maxTxPowerIndex, maxDR) {
  // Iterative form of the Go recursion (identical result).
  while (nStep !== 0) {
    if (nStep > 0) {
      if (dr < maxDR) {
        // Increase the DR.
        dr++;
      } else if (txPowerIndex < maxTxPowerIndex) {
        // Decrease the TxPower (higher index = lower power).
        txPowerIndex++;
      }
      nStep--;
    } else {
      if (txPowerIndex > 0) {
        // Increase TxPower (lower index = higher power).
        txPowerIndex--;
      }
      nStep++;
    }
  }
  return { txPowerIndex: txPowerIndex, dr: dr };
}

function getNbTrans(currentNbTrans, pktLossRate) {
  if (currentNbTrans < 1) {
    currentNbTrans = 1;
  }
  if (currentNbTrans > 3) {
    currentNbTrans = 3;
  }

  const table = pktLossRateTable();
  if (pktLossRate < 5) {
    return table[0][currentNbTrans - 1];
  } else if (pktLossRate < 10) {
    return table[1][currentNbTrans - 1];
  } else if (pktLossRate < 30) {
    return table[2][currentNbTrans - 1];
  }
  return table[3][currentNbTrans - 1];
}

function getPacketLossPercentage(req) {
  if (req.uplinkHistory.length < requiredHistoryCount()) {
    return 0;
  }

  let lostPackets = 0;
  let previousFCnt = 0;

  for (let i = 0; i < req.uplinkHistory.length; i++) {
    const m = req.uplinkHistory[i];
    if (i === 0) {
      previousFCnt = m.fCnt;
      continue;
    }
    lostPackets += m.fCnt - previousFCnt - 1; // expected difference of 1
    previousFCnt = m.fCnt;
  }

  return (lostPackets / req.uplinkHistory.length) * 100;
}
