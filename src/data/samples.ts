import type { Mode } from '../types';

export interface SampleChip {
  id: string;
  label: string;
  mode: Mode;
  persona?: string;
  intent?: string;
  text: string;
}

export const SAMPLE_CHIPS: SampleChip[] = [
  {
    id: 'repair',
    label: 'Repair and maintenance',
    mode: 'A',
    text: 'Replacing a laptop battery. 1. Power off the laptop and unplug the charger. 2. Remove the ten screws on the bottom cover. 3. Lift the bottom cover off. 4. Lift the battery out of its bay. 5. Seat the new battery and reconnect it.',
  },
  {
    id: 'lab',
    label: 'Lab protocols',
    mode: 'A',
    text: 'Preparing 1.0 L of 1M sodium chloride (NaCl) solution. 1. Put on lab coat, safety goggles, and nitrile gloves. 2. Calibrate the analytical balance and weigh exactly 58.44 g of reagent-grade NaCl into a clean weigh boat. 3. Transfer the weighed NaCl carefully through a funnel into a clean 1.0 L volumetric flask and rinse the weigh boat into the flask with a small stream of deionized water. 4. Add approximately 700 mL of deionized water to the flask and swirl gently until the salt is completely dissolved. 5. Allow the solution to equilibrate to room temperature, then add deionized water slowly with a dropper until the bottom of the meniscus rests squarely on the 1.0 L calibration mark. 6. Stopper the flask securely and invert it 10 times to mix thoroughly. 7. Label the flask with the solution name, molarity (1M NaCl), date, hazard status, and your initials.',
  },
  {
    id: 'sop',
    label: 'SOPs and compliance',
    mode: 'A',
    text: 'Revoking system access for a departing employee. 1. Verify the signed termination ticket from HR including the exact effective date and time. 2. Disable the employee single sign-on (SSO) account and revoke all active session tokens and OAuth grants. 3. Remove the employee from all shared email groups, code repositories, and cloud IAM roles. 4. Rotate any shared API keys, service credentials, or admin passwords the employee had access to. 5. Collect and record the serial numbers of all company-owned hardware and physical security badges. 6. Confirm with the department manager that required files have been transferred to an active owner. 7. Log completion timestamps and reviewer sign-off in the compliance audit register and close the ticket.',
  },
  {
    id: 'geo',
    label: 'Product pages for AI search',
    mode: 'B',
    persona: 'Frequent business traveler',
    intent: 'Compare before buying',
    text: `Orbix Lite 14 — Built to move with you.

Meet the Orbix Lite 14, an ultralight everyday laptop engineered for long days away from the wall outlet. Weighing just 1.08 kg with a slim anodized aluminum chassis, it slips effortlessly into a commuter tote or carry-on sleeve without adding bulk.

All-day battery life
Work from your morning flight through evening emails without hunting for a plug. The Orbix Lite 14 delivers up to 16 hours of continuous local video playback and up to 13 hours of mixed web browsing on a single charge.

Compact fast charging
Every Orbix Lite 14 ships with a pocket-sized 65W USB-C power adapter featuring a braided 2-meter cable. Plug in for 30 minutes to reach 55% charge when you only have a quick layover between gates.

Display and typing
The 14-inch matte anti-glare IPS panel stays legible under bright airport windows, paired with a full-size backlit scissor keyboard and a wide glass precision trackpad.`,
  },
];

export const BUYER_PERSONAS = [
  'Frequent business traveler',
  'IT manager buying for a team',
  'University student on a budget',
  'Software developer',
  'First-time small business owner',
];

export const BUYER_INTENTS = [
  'Compare before buying',
  'Check compatibility and setup',
  'Evaluate long-term reliability',
  'Justify the purchase to a manager',
];
