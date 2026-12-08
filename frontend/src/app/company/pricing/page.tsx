'use client';
// Pricing: an app studio's catalog, hourly rates and project settings; a design office's fee and services.
import CompanyFrame from '../../../components/company/CompanyFrame';
import StudioPricing from '../../../components/company/StudioPricing';
import OfficeSettings from '../../../components/realestate/OfficeSettings';

export default function PricingPage() {
  return (
    <CompanyFrame active="companyPricing" page="pricing">
      {({profile, reload}) => (profile.sector === 'real_estate'
        ? <div className="mk-narrow"><OfficeSettings profile={profile} reload={reload} /></div>
        : <StudioPricing profile={profile} reload={reload} />)}
    </CompanyFrame>
  );
}
