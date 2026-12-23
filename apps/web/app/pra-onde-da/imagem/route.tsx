import { reachImage } from '../../_reach/image';

/** The Portuguese page's link preview, and its image for stories with `?story=1`. */
export const GET = (request: Request) => reachImage(request, 'pt');
