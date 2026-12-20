-- DigiLocker is gone: partners send their Aadhaar number and card photos and the team checks them.
-- kyc_requests only held unfinished verification attempts (cleared every 24 hours).
DROP TABLE "kyc_requests";
DROP TYPE "KycRequestStatus";
