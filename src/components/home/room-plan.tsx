/** Floor plan of a shared flat with one room open. A drawing, not a real home. */
export function RoomPlan({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 380" className={className} aria-hidden="true" focusable="false">
      <rect x="6" y="6" width="508" height="368" fill="#fff" />
      <rect x="318" y="6" width="196" height="178" fill="#cfeee6" />
      <g stroke="#0b1f3a" strokeWidth="11" fill="none" strokeLinecap="square">
        <path d="M6 6h508v368H290M220 374H6V6M186 6v120M186 184H6M318 6v98M318 158v26h196M318 184v66M318 306v68M186 184v-8M186 250v124M6 250h60M122 250h64" />
      </g>
      <g stroke="#95a1b1" strokeWidth="2.5" fill="none">
        <path d="M186 126a56 56 0 0 0 56 50M122 250a56 56 0 0 1-56-56M318 104a54 54 0 0 1-54 54M318 306a56 56 0 0 1-56-56M220 374a70 70 0 0 1 70-70v70" />
        <path d="M28 30h92v66H28zM28 30h26v66H28zM404 30h86v110h-86zM404 30h86v32h-86z" />
        <path d="M344 290h54v62h-54zM430 206h64v44h-64zM446 218h32v20h-32zM20 272h140v34H20zM32 280h26v18H32zM210 204h82v30h-82zM340 210h70v24h-70z" />
        <circle cx="86" cy="342" r="16" /><circle cx="126" cy="342" r="16" />
      </g>
    </svg>
  );
}
