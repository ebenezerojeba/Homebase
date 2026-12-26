import type { Metadata } from "next";
import { RentCalculator } from "@/components/market/rent-calculator";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Move-in cost calculator — ${APP_NAME}`,
  description: "Add up rent, caution deposit, service charge and other costs to see what you need to move in, and what housing costs you each month.",
};

export default function RentCalculatorPage() {
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Move-in cost calculator</h1>
        <p className="mt-2 text-ink-600">Everything is calculated in your browser — nothing you type here is sent anywhere.</p>
      </div>
      <RentCalculator />
    </main>
  );
}
