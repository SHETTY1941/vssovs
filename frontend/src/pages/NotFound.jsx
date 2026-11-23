import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import { useTitle } from '../hooks/useTitle.js';

export default function NotFound() {
  useTitle('Not found');
  return (
    <Layout nav="public">
      <h1 className="page-title">There is no page here</h1>
      <p className="page-lede">Check the address, or start again from the home page.</p>
      <Link className="btn btn--quiet" to="/">Back to the home page</Link>
    </Layout>
  );
}
