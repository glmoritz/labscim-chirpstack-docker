# LabSCim Modified ADR (ChirpStack v4)

`adr_labscim.js` is the **Modified ADR** used for the paper's `LoRaOnlyADR` result.

## What it changes vs stock ChirpStack ADR
It is brocaar's stock default ADR handler with **one** logic change: the SNR used to
compute the rate/power margin is the **mean** of per-packet SNR over uplinks sent at the
current TxPowerIndex (`getMeanSNR`), instead of the stock **max** over history
(`getMaxSNR`). Everything else (NbTrans / packet-loss table, step logic) is unchanged.

## Provenance
Ported faithfully from the ChirpStack **v3** network-server Go plugin
`github.com/glmoritz/labscimadr` (`src/main.go`, commit `ac5a749`, 2021-08-23), which the
paper's original `LoRaOnlyADR` data was generated with. The v3 Go plugin does not load into
ChirpStack v4, so this JS port reproduces the identical algorithm on the current v4 stack.

## How to enable
1. `chirpstack.toml` already registers it:
   ```toml
   [network]
     adr_plugins = ["/etc/chirpstack/adr_labscim.js"]
   ```
   (The `./configuration/chirpstack` dir is mounted at `/etc/chirpstack` by docker-compose.)
2. Restart the `chirpstack` service.
3. In the ChirpStack web UI, set the **Device Profile → ADR algorithm** to
   **"LabSCim ADR algorithm"** for the devices in the experiment.

The stock **max-SNR** ADR (for `LoRaOnly`, the non-modified comparison) is ChirpStack's
built-in "Default ADR algorithm" — leave the device profile on that.
