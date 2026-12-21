import {MapPin, PhoneCall} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import './FloatingContactActions.css';

const SHOP_PHONE = '+37361060503';
// Confirmed entrance to ORTOMED from Strada Decebal.
const GOOGLE_MAPS_DIRECTIONS = 'https://www.google.com/maps/dir/?api=1&destination=47.77373324516965%2C27.898028438558466&dir_action=navigate';

// Google Maps handles the visitor's current location and may open its installed mobile app.
// Use same-tab navigation: browser cannot defer a newly created blank tab.

/** Public-facing quick actions, deliberately outside the admin/workspace routes. */
export default function FloatingContactActions() {
  const {i18n} = useTranslation();
  const ru = i18n.language.toLowerCase().startsWith('ru');
  return (
    <nav className="om-floating-actions" aria-label={ru ? 'Быстрая связь с ORTOMED' : 'Contact rapid ORTOMED'}>
      <a className="om-floating-action om-floating-action--call"
        href={`tel:${SHOP_PHONE}`}
        aria-label={ru ? 'Позвонить в ORTOMED: +373 610 605 03' : 'Sună la ORTOMED: +373 610 605 03'}
        title={ru ? 'Позвонить в ORTOMED' : 'Sună la ORTOMED'}>
        <span className="om-floating-action__icon"><PhoneCall size={22} aria-hidden="true" /></span>
        <span className="om-floating-action__label">{ru ? 'Позвонить' : 'Sună acum'}</span>
      </a>
      <a className="om-floating-action om-floating-action--route"
        href={GOOGLE_MAPS_DIRECTIONS}
        target="_self"
        aria-label={ru ? 'Построить маршрут к ORTOMED в Google Maps' : 'Traseu către ORTOMED în Google Maps'}
        title={ru ? 'Построить маршрут' : 'Indicații de orientare'}>
        <span className="om-floating-action__icon"><MapPin size={22} aria-hidden="true" /></span>
        <span className="om-floating-action__label">{ru ? 'Маршрут' : 'Traseu'}</span>
      </a>
    </nav>
  );
}
