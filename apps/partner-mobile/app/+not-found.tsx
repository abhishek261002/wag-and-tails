import { Redirect } from 'expo-router';

/** A link to a page that does not exist opens the app's start page, not the router's black debug page. */
export default function NotFound() {
  return <Redirect href="/" />;
}
