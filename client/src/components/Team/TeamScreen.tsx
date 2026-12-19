import { Navigate } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import TeammateList from './TeammateList';

/** `/agents/team`: the teammate list as a screen of its own, for phones. */
export default function TeamScreen() {
  const isWide = useMediaQuery('(min-width: 768px)');
  if (isWide) {
    return <Navigate to="/agents" replace />;
  }
  return <TeammateList />;
}
