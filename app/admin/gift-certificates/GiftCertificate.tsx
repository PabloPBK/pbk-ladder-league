import Image from "next/image";
import { giftCertificateSaleDate, certificateNumber, certificateValue, type GiftCertificate as CertificateRecord } from "@/lib/data/gift-certificates";
import styles from "./gift-certificate.module.css";

export function GiftCertificate({ certificate, showPurchaser = false }: {
  certificate: CertificateRecord;
  showPurchaser?: boolean;
}) {
  return (
    <article className={styles.certificate} aria-label="Gift certificate preview">
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Image src="/pbk-logo.png" alt="Pickleball Kingdom" width={164} height={60} unoptimized preload />
          <span>Lynnwood</span>
        </div>
        <div className={styles.details}>
          <div className={styles.offer}>
            <h2>{certificate.podplay_receipt === "TRAINING-0000" ? "TRAINING ONLY — NOT VALID FOR REDEMPTION" : "Gift Certificate"}</h2>
            <p className={styles.value}>{certificateValue(certificate.amount_cents)}</p>
            {certificate.recipient && <p className={styles.recipient}>Presented to <strong>{certificate.recipient}</strong></p>}
            {certificate.gift_message && <p className={styles.message}>{certificate.gift_message}</p>}
            {showPurchaser && certificate.purchaser && (
              <p className={styles.recipient}>Purchased by <strong>{certificate.purchaser}</strong></p>
            )}
          </div>
          <div className={styles.verification}>
            <div className={styles.stamp}>Club stamp required</div>
            <div className={styles.initials}><span>Staff initials</span><span aria-hidden="true" /></div>
          </div>
        </div>
        <dl className={styles.metadata}>
          <div><dt>Certificate</dt><dd>{certificate.podplay_receipt === "TRAINING-0000" ? "TEST-0001" : certificateNumber(certificate.certificate_number)}</dd></div>
          <div><dt>PodPlay receipt</dt><dd>{certificate.podplay_receipt ?? "Pending verification"}</dd></div>
          <div><dt>Issued</dt><dd>{giftCertificateSaleDate(certificate)}</dd></div>
        </dl>
      </div>
    </article>
  );
}
