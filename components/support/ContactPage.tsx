import { storefrontConfig, supportHref } from '../../lib/storefront-config';
import { ContactForm } from './ContactForm';
import { Action, Breadcrumb, Intro } from './SupportPage';

export function ContactPage() {
  const channels = storefrontConfig.supportChannels;
  return <div className="shell support-page">
    <Breadcrumb title="Contact" />
    <div className="support-contact">
      <div>
        <Intro title="Contact us" kicker="Customer service"><p>Questions about a jersey, printing or an order? Find the relevant help topic or check your details in the form.</p></Intro>
        <section className="support-contact-topics">
          <h2>Support channels</h2>
          {channels.length === 0 ? <p>Contact channels are pending confirmation.</p> : <ul>{channels.map(channel => <li key={supportHref(channel)}><a href={supportHref(channel)}>{channel.label}</a></li>)}</ul>}
          <div className="support-topic-links">
            <Action href="/help" label="Help Center" />
            <Action href="/track-order" label="Track an order" />
            <Action href="/delivery" label="Delivery information" />
            <Action href="/returns" label="Returns and exchanges" />
          </div>
        </section>
      </div>
      <ContactForm />
    </div>
  </div>;
}
