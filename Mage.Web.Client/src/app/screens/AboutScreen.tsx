import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { APP_NAME, SOURCE_REPO_URL } from '../brand';
import { CommitStamp } from '../CommitStamp';
import { useServerInfo } from '../queries';
import { registerMessages, useT } from '../i18n';
import messages from '../i18n/en/about';
import { RichText } from '../i18n/RichText';
import styles from './AboutScreen.module.css';

const XMAGE_URL = 'https://github.com/magefree/mage';
const PLAYMAT_URL = 'https://github.com/arcanite24/playmat';
const NEXUS_URL = 'https://github.com/Adamychen/xmage-nexus';
const FAN_CONTENT_POLICY_URL = 'https://company.wizards.com/en/legal/fancontentpolicy';
const SCRYFALL_URL = 'https://scryfall.com';

registerMessages(messages);

/** Where the client comes from, credits, licences and the Fan Content notice. Readable before signing in. */
export function AboutScreen({ sourceRepo = SOURCE_REPO_URL }: { sourceRepo?: string | null }) {
  const navigate = useNavigate();
  const t = useT();
  const serverInfo = useServerInfo().data;
  const app = { app: APP_NAME };
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  const translation = t('about.wotc.translation', app);
  const versionPrefix = t('about.version', { version: '' }).trim();
  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <button type="button" className={styles.back} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          <ArrowLeft size={16} aria-hidden="true" /> {t('about.back')}
        </button>
        <h1 className={styles.title}>{t('about.title', app)}</h1>
        <p className={styles.lede}>{t('about.lede', app)}</p>
        <p className={styles.version}>
          <CommitStamp prefix={versionPrefix} serverCommit={serverInfo?.commit} serverVersion={serverInfo?.version} />
        </p>

        <section className={styles.section} aria-labelledby="about-wotc">
          <h2 id="about-wotc">{t('about.wotc')}</h2>
          {/* the Fan Content Policy notice is quoted in English, as Wizards words it; a translation follows */}
          <p lang="en">
            <RichText
              text={t('about.wotc.policy', app)}
              parts={{ policy: <a href={FAN_CONTENT_POLICY_URL} target="_blank" rel="noreferrer">{t('about.wotc.policyLink')}</a> }}
            />
          </p>
          {translation && <p>{translation}</p>}
          <p>{t('about.wotc.trademarks')}</p>
        </section>

        <section className={styles.section} aria-labelledby="about-origin">
          <h2 id="about-origin">{t('about.origin')}</h2>
          <p><RichText text={t('about.origin.text', app)} parts={{ playmat: link(PLAYMAT_URL, 'Playmat') }} /></p>
          <p>{t('about.origin.ai', app)}</p>
        </section>

        <section className={styles.section} aria-labelledby="about-credits">
          <h2 id="about-credits">{t('about.credits')}</h2>
          <ul>
            <li><RichText text={t('about.credits.xmage')} parts={{ xmage: link(XMAGE_URL, 'XMage') }} /></li>
            <li><RichText text={t('about.credits.playmat', app)} parts={{ playmat: link(PLAYMAT_URL, 'Playmat') }} /></li>
            <li><RichText text={t('about.credits.nexus')} parts={{ nexus: link(NEXUS_URL, 'XMage Nexus') }} /></li>
            {sourceRepo && (
              <li>
                <RichText text={t('about.credits.source', app)} parts={{ repository: link(sourceRepo, t('about.credits.repository')) }} />
              </li>
            )}
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="about-scryfall">
          <h2 id="about-scryfall">{t('about.images')}</h2>
          <p><RichText text={t('about.images.text', app)} parts={{ scryfall: link(SCRYFALL_URL, 'Scryfall') }} /></p>
        </section>

        <section className={styles.section} aria-labelledby="about-type">
          <h2 id="about-type">{t('about.type')}</h2>
          <ul>
            <li>{t('about.type.barlow')}</li>
            <li>{t('about.type.mana')}</li>
            <li>{t('about.type.ui')}</li>
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="about-data">
          <h2 id="about-data">{t('about.data')}</h2>
          <p>{t('about.data.browser', app)}</p>
          <p>{t('about.data.server')}</p>
        </section>

        <p className={styles.foot}><Link to="/">{t('about.backTo', app)}</Link></p>
      </div>
    </main>
  );
}
