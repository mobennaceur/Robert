import { useEffect } from 'preact/hooks';
import { noticeText } from '../../../core/domain/notices.ts';
import { Loading } from '../../design/ui.tsx';
import { when } from '../../format.ts';
import { call, loadMe, space, useData } from '../../platform/session.ts';
import { Screen } from './screen.tsx';

export function Notices() {
  const { data } = useData('notices.list');
  useEffect(() => {
    // Lues quand l'écran a été vu, pas avant.
    const timer = setTimeout(
      () =>
        call('notices.read')
          .then(loadMe)
          .catch(() => undefined),
      1_500,
    );
    return () => clearTimeout(timer);
  }, []);
  const driver = space.value === 'driver';
  return (
    <Screen cap="Notifications" parent={driver ? 'agenda' : 'reserver'} right={<span />} title="Notifications">
      {!data ? (
        <Loading />
      ) : data.length ? (
        <ul class="ligne-suite" style={{ marginTop: 18 }}>
          {data.map((n) => {
            const t = noticeText(n.kind, n.data);
            const inside = (
              <>
                <span class="rang entre">
                  <span class="fort" style={{ fontSize: '1.03rem' }}>
                    {t.title}
                  </span>
                  {!n.read && <span class="orange petit">Nouveau</span>}
                </span>
                <span class="doux" style={{ display: 'block', marginTop: 4 }}>
                  {t.body}
                </span>
                <span class="petit faible" style={{ display: 'block', marginTop: 4 }}>
                  {when(n.at)}
                </span>
              </>
            );
            const href = n.rideId
              ? n.kind === 'proposal'
                ? '#/demandes'
                : `#/${driver ? 'course' : 'trajet'}/${n.rideId}`
              : null;
            return (
              <li key={n.id}>
                {href && n.kind !== 'introducer' ? (
                  <a href={href} style={{ display: 'block', padding: '14px 0', textDecoration: 'none' }}>
                    {inside}
                  </a>
                ) : (
                  <div style={{ padding: '14px 0' }}>{inside}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p class="vide">Rien pour le moment. Les confirmations, les départs et les réponses s’afficheront ici.</p>
      )}
    </Screen>
  );
}
