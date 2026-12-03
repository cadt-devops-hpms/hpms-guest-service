-- Safety net under the atomic redemption update: the balance can never go negative.
ALTER TABLE "Guest"
  ADD CONSTRAINT "Guest_loyaltyPointsBalance_non_negative" CHECK ("loyaltyPointsBalance" >= 0);
