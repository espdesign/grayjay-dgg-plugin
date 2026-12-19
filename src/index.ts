import { createPluginSource } from "./plugin";

const impl = createPluginSource();

source.enable = impl.enable;
source.saveState = impl.saveState;
source.disable = impl.disable;
source.getHome = impl.getHome;
source.searchSuggestions = impl.searchSuggestions;
source.getSearchCapabilities = impl.getSearchCapabilities;
source.search = impl.search;
source.isChannelUrl = impl.isChannelUrl;
source.getChannel = impl.getChannel;
source.getChannelContents = impl.getChannelContents;
source.isContentDetailsUrl = impl.isContentDetailsUrl;
source.getContentDetails = impl.getContentDetails;
source.getComments = impl.getComments;
source.getLiveChatWindow = impl.getLiveChatWindow;
